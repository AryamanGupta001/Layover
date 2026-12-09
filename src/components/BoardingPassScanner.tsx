"use client";

import { useEffect, useRef, useState } from "react";

// Reads a boarding pass barcode three ways: live camera, a photo upload, or pasted text.
// Camera and photo use the browser's built-in BarcodeDetector (Chrome and Edge on Android and
// desktop, where the platform supports PDF417). Safari does not have it yet, so iPhone users
// fall back to pasted text or typing their flight by hand. Nothing here leaves the browser:
// the parent decides what to do with the text.

type Detected = { rawValue: string };
type Detector = { detect(source: ImageBitmapSource): Promise<Detected[]> };
type DetectorCtor = {
  new (options?: { formats?: string[] }): Detector;
  getSupportedFormats?: () => Promise<string[]>;
};

const WANTED = ["pdf417", "qr_code", "aztec", "data_matrix"];

function getCtor(): DetectorCtor | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector ?? null;
}

async function makeDetector(): Promise<{ detector: Detector; pdf417: boolean } | null> {
  const Ctor = getCtor();
  if (!Ctor) return null;
  try {
    const supported = (await Ctor.getSupportedFormats?.()) ?? WANTED;
    const formats = WANTED.filter((format) => supported.includes(format));
    if (formats.length === 0) return null;
    return { detector: new Ctor({ formats }), pdf417: formats.includes("pdf417") };
  } catch {
    return null;
  }
}

export default function BoardingPassScanner({ onScan }: { onScan: (raw: string) => void }) {
  const [canScan, setCanScan] = useState(false);
  const [camera, setCamera] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasted, setPasted] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const onScanRef = useRef(onScan);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    makeDetector().then((made) => {
      setCanScan(made !== null);
      if (made && !made.pdf417) {
        setMessage("This browser may not read PDF417, the barcode most boarding passes use. If scanning fails, paste the text or enter your flight by hand.");
      }
    });
  }, []);

  // Live camera: look at a frame four times a second until a barcode is found.
  useEffect(() => {
    if (!camera) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stream: MediaStream | null = null;

    (async () => {
      const made = await makeDetector();
      if (!made) {
        setMessage("This browser cannot read barcodes. Paste the text or enter your flight by hand.");
        setCamera(false);
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (stopped) return;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();

        const tick = async () => {
          if (stopped) return;
          try {
            const found = await made.detector.detect(video);
            if (found[0]?.rawValue) {
              setCamera(false);
              onScanRef.current(found[0].rawValue);
              return;
            }
          } catch {
            // The frame was not ready. Try the next one.
          }
          timer = setTimeout(tick, 250);
        };
        tick();
      } catch {
        setMessage("Could not open the camera. Check the permission, or upload a photo instead.");
        setCamera(false);
      }
    })();

    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [camera]);

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setMessage(null);

    const made = await makeDetector();
    if (!made) {
      setMessage("This browser cannot read barcodes from photos. Paste the text or enter your flight by hand.");
      return;
    }
    try {
      const bitmap = await createImageBitmap(file);
      const found = await made.detector.detect(bitmap);
      bitmap.close();
      if (found[0]?.rawValue) onScan(found[0].rawValue);
      else setMessage("No barcode found in that photo. Try a sharper, well-lit photo of just the barcode.");
    } catch {
      setMessage("Could not read that image.");
    }
  }

  function submitPasted(event: React.FormEvent) {
    event.preventDefault();
    if (!pasted.trim()) return;
    onScan(pasted);
    setPasted("");
    setPasteOpen(false);
  }

  return (
    <div className="scanner">
      <div className="scanner-actions">
        {canScan && (
          <button type="button" className="btn-secondary" onClick={() => { setMessage(null); setCamera((on) => !on); }}>
            {camera ? "Stop camera" : "Scan with camera"}
          </button>
        )}
        <label className="btn-secondary file-label">
          Upload a photo
          <input type="file" accept="image/*" onChange={onFile} hidden />
        </label>
        <button type="button" className="btn-secondary" onClick={() => setPasteOpen((open) => !open)}>
          Paste barcode text
        </button>
      </div>

      {camera && <video ref={videoRef} className="scanner-video" muted playsInline />}

      {pasteOpen && (
        <form onSubmit={submitPasted} className="scanner-paste">
          <textarea
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            placeholder="M1SHARMA/ANITA       E..."
            aria-label="Boarding pass barcode text"
            spellCheck={false}
          />
          <button type="submit" className="btn-secondary">
            Use this barcode
          </button>
        </form>
      )}

      {message && <p className="muted">{message}</p>}
    </div>
  );
}
