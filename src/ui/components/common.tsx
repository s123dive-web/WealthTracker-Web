import type { ReactNode } from "react";
import { formatINR } from "../../money";

/** An amount with its sign in words: never colour alone (N6). */
export function Signed({ amount, pct }: { amount: number; pct?: string }) {
  const rounded = Math.round(amount);
  if (rounded === 0) return <span>{formatINR(0)} (no gain or loss)</span>;
  const word = rounded > 0 ? "gain" : "loss";
  return (
    <span className={word}>
      {rounded > 0 ? "+" : ""}
      {formatINR(amount)}
      {pct ? ` (${pct})` : ""} {word}
    </span>
  );
}

export function Banner({ kind, title, children, role }: { kind: "warn" | "error" | "ok"; title?: string; children?: ReactNode; role?: "alert" | "status" }) {
  return (
    <div className={`banner ${kind}`} role={role}>
      {title ? <strong>{title}</strong> : null}
      {children}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="card center">
      <h2>{title}</h2>
      {children}
    </div>
  );
}
