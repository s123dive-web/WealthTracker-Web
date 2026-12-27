import { dataChecks, TABS } from "../../money";
import { EmptyState } from "../components/common";
import { href } from "../router";
import { useApp, useData } from "../store";

const RULES: Record<string, string> = {
  F8a: "No price",
  F8b: "Buy date in the future",
  F8c: "Buy date after last update",
  F8d: "Owner names nearly the same",
  F8e: "Metal buy price looks wrong",
  F8f: "Invested, but no value",
};

export function Checks() {
  const data = useData();
  const { today } = useApp();
  const hits = dataChecks(data, today);
  return (
    <>
      <h1>
        Data to check <span className="muted small">({hits.length})</span>
      </h1>
      <p className="muted small">Rows that look wrong. Nothing is changed for you: open the row, check it, and correct it if needed.</p>
      {hits.length === 0 ? (
        <EmptyState title="Nothing to check">
          <p className="muted">All rows passed the six checks.</p>
        </EmptyState>
      ) : (
        <ul className="list" aria-label="Rows to check">
          {hits.map((hit, i) => (
            <li key={`${hit.rule}-${hit.id}-${i}`} className="card" data-check={`${hit.rule}:${hit.id}`}>
              <div>
                <strong>{RULES[hit.rule] ?? hit.rule}</strong>
                <span className="tag">{hit.tab}</span>
              </div>
              <p>{hit.message}</p>
              <div>
                <a className="button small" href={href(TABS[hit.tabKey].slug, hit.id)}>Open row</a>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
