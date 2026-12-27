import { useMemo, useState, type ReactNode } from "react";
import type { Snapshot, TabDef, TabKey } from "../../money";
import { EmptyState } from "../components/common";
import { href } from "../router";
import { useApp, useData } from "../store";
import { TAB_VIEWS } from "../tabsView";

type Row = { id: string };
type ScreenTab = Exclude<TabKey, "propertyHistory">;

export function DataScreen({ tab, charts }: { tab: TabDef; charts?: (data: Snapshot) => ReactNode }) {
  const data = useData();
  const { unreachable } = useApp();
  const view = TAB_VIEWS[tab.key as ScreenTab];
  const rows = data[tab.key] as unknown as Row[];
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState(view.sorts[0]!.key);
  const [descending, setDescending] = useState(false);
  const [mode, setMode] = useState<"list" | "charts">("list");

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const sort = view.sorts.find((s) => s.key === sortKey) ?? view.sorts[0]!;
    const matching = needle ? rows.filter((r) => view.search(r, data).toLowerCase().includes(needle)) : [...rows];
    matching.sort((a, b) => {
      const [x, y] = [sort.value(a, data), sort.value(b, data)];
      const order = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
      return descending ? -order : order;
    });
    return matching;
  }, [rows, data, query, sortKey, descending, view]);

  const addLabel = `Add ${tab.singular}`;
  return (
    <>
      <div className="row between">
        <h1>
          {tab.title} <span className="muted small">({rows.length})</span>
        </h1>
        {unreachable ? (
          <button type="button" className="button primary" disabled>{addLabel}</button>
        ) : (
          <a className="button primary" href={href(tab.slug, "new")}>{addLabel}</a>
        )}
      </div>

      {charts ? (
        <div className="segmented" role="group" aria-label="View">
          <button type="button" aria-pressed={mode === "list"} onClick={() => setMode("list")}>List</button>
          <button type="button" aria-pressed={mode === "charts"} onClick={() => setMode("charts")}>Charts</button>
        </div>
      ) : null}

      {mode === "charts" && charts ? (
        rows.length === 0 ? <EmptyState title={`No ${tab.title.toLowerCase()} to chart yet`} /> : charts(data)
      ) : (
        <>
          {rows.length > 0 ? (
            <div className="toolbar">
              <div className="field">
                <label htmlFor="search">Search</label>
                <input id="search" className="input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
              </div>
              <div className="field">
                <label htmlFor="sort">Sort by</label>
                <select id="sort" className="input" value={sortKey} onChange={(e) => setSortKey(e.target.value)}>
                  {view.sorts.map((s) => (
                    <option key={s.key} value={s.key}>{s.label}</option>
                  ))}
                </select>
              </div>
              <button type="button" className="button" onClick={() => setDescending((d) => !d)} aria-label={`Sort order: ${descending ? "high to low" : "low to high"}. Change order`}>
                {descending ? "High to low ↓" : "Low to high ↑"}
              </button>
            </div>
          ) : null}

          {rows.length === 0 ? (
            <EmptyState title={`No ${tab.title.toLowerCase()} yet`}>
              <p className="muted">Use “{addLabel}” to add the first one.</p>
            </EmptyState>
          ) : shown.length === 0 ? (
            <EmptyState title={`Nothing matches “${query.trim()}”`}>
              <button type="button" className="button" onClick={() => setQuery("")}>Clear search</button>
            </EmptyState>
          ) : (
            <ul className="list" aria-label={tab.title}>
              {shown.map((row) => {
                const card = view.card(row, data);
                return (
                  <li key={row.id}>
                    <a className="item" href={href(tab.slug, row.id)} data-row={row.id}>
                      <span className="name">
                        {card.name}
                        {card.tag ? <span className="tag">{card.tag}</span> : null}
                      </span>
                      <span className="amount">
                        {card.amount}
                        {card.note ? <small>{card.note}</small> : null}
                      </span>
                      <span className="facts">{card.facts}</span>
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </>
  );
}
