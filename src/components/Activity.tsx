import { dateTime } from "@/lib/format";
import { describe } from "@/lib/activity";

export function ActivityList({ rows }: { rows: { id: number; actor: string; action: string; detail: string; createdAt: Date }[] }) {
  if (!rows.length) return <p className="note">Nothing yet.</p>;
  return (
    <ul className="small" style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 8 }}>
      {rows.map((r) => (
        <li key={r.id}>
          <b>{r.actor}</b> {describe(r.action)}
          {r.detail && <>: {r.detail}</>}
          <div className="muted">{dateTime(r.createdAt)}</div>
        </li>
      ))}
    </ul>
  );
}
