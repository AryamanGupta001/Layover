"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const REASONS = [
  { value: "harassment", label: "Harassment or abuse" },
  { value: "unsafe", label: "Made me feel unsafe" },
  { value: "spam", label: "Spam or selling" },
  { value: "fake_profile", label: "Fake profile" },
  { value: "other", label: "Something else" },
];

type Props = { userId: string; memberId: string; memberName: string; poolId: string };

export default function MemberActions({ userId, memberId, memberName, poolId }: Props) {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState(REASONS[0].value);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function block() {
    if (!window.confirm(`Block ${memberName}? You will no longer see each other's profile or messages.`)) return;
    setBusy(true);
    const { error } = await supabase.from("blocks").insert({ blocker_id: userId, blocked_id: memberId });
    setBusy(false);
    if (error) return setNotice("Could not block this person. Please try again.");
    router.refresh();
  }

  async function report(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    const { error } = await supabase.from("reports").insert({
      reporter_id: userId,
      reported_id: memberId,
      pool_id: poolId,
      reason,
      details: details.trim() || null,
    });
    setBusy(false);
    if (error) return setNotice("Could not send your report. Please try again.");
    setReporting(false);
    setDetails("");
    setNotice("Thanks. Your report was sent. You can also block this person.");
  }

  return (
    <div>
      <div className="member-actions">
        <button type="button" className="link-button" onClick={() => setReporting((open) => !open)} disabled={busy}>
          Report
        </button>
        <button type="button" className="link-button" onClick={block} disabled={busy}>
          Block
        </button>
      </div>

      {reporting && (
        <form className="report-form" onSubmit={report}>
          <select value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason">
            {REASONS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
          <textarea
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            maxLength={1000}
            placeholder="Anything we should know? (optional)"
          />
          <button type="submit" className="btn-secondary" disabled={busy}>
            Send report
          </button>
        </form>
      )}

      {notice && <p className="muted">{notice}</p>}
    </div>
  );
}
