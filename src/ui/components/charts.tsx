// Hand-drawn SVG charts (no chart library, no inline styles, so they run under the app's strict CSP).
// Every chart has its values written on it and a text table underneath (R4).

import type { ReactNode } from "react";
import { formatCompact, formatDate, formatINR, formatPct, isoToSerial, type PnlBar, type PropertySeries, type Slice } from "../../money";
import { Signed } from "./common";

const W = 328; // drawing width in px at a 360 px screen
const ROW = 44;
const BAR = 12;
const R = 4;

const clip = (text: string, max = 26) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** A bar from x0 to x1 with only its data end rounded; the other end sits flat on the baseline. */
function barPath(x0: number, x1: number, y: number): string {
  const length = Math.abs(x1 - x0);
  const r = Math.min(R, length);
  const dir = x1 >= x0 ? 1 : -1;
  const sweep = dir === 1 ? 1 : 0;
  return [
    `M${x0},${y}`,
    `H${x1 - dir * r}`,
    `A${r},${r} 0 0 ${sweep} ${x1},${y + r}`,
    `V${y + BAR - r}`,
    `A${r},${r} 0 0 ${sweep} ${x1 - dir * r},${y + BAR}`,
    `H${x0}Z`,
  ].join(" ");
}

function ChartFrame({ id, title, note, table, children }: { id: string; title: string; note?: string; table: ReactNode; children: ReactNode }) {
  return (
    <section className="card chart" aria-labelledby={`${id}-title`} data-chart={id}>
      <h2 id={`${id}-title`}>{title}</h2>
      {note ? <p className="muted small">{note}</p> : null}
      {children}
      <details className="table-alt">
        <summary>Show as a table</summary>
        {table}
      </details>
    </section>
  );
}

function NoData({ children }: { children: ReactNode }) {
  return <p className="muted">{children}</p>;
}

/** Ranked horizontal bars in one colour, largest first, with each value and its share written out. */
export function BarChart({ id, title, note, slices, valueHeader, empty }: { id: string; title: string; note?: string; slices: Slice[]; valueHeader: string; empty: string }) {
  const shown = slices.filter((s) => s.value > 0);
  const total = shown.reduce((a, b) => a + b.value, 0);
  const max = Math.max(...shown.map((s) => s.value), 1);
  const share = (value: number) => (total > 0 ? formatPct(value / total) : "");
  const table = (
    <table>
      <thead>
        <tr>
          <th scope="col">{valueHeader}</th>
          <th scope="col" className="num">Amount</th>
          <th scope="col" className="num">Share</th>
        </tr>
      </thead>
      <tbody>
        {slices.map((s) => (
          <tr key={s.label}>
            <th scope="row">{s.label}</th>
            <td className="num">{formatINR(s.value)}</td>
            <td className="num">{s.value > 0 ? share(s.value) : "0.0%"}</td>
          </tr>
        ))}
        <tr className="total">
          <th scope="row">Total</th>
          <td className="num">{formatINR(slices.reduce((a, b) => a + b.value, 0))}</td>
          <td className="num" />
        </tr>
      </tbody>
    </table>
  );
  return (
    <ChartFrame id={id} title={title} note={note} table={table}>
      {shown.length === 0 ? (
        <NoData>{empty}</NoData>
      ) : (
        <svg viewBox={`0 0 ${W} ${shown.length * ROW}`} role="img" aria-label={`${title}. Bar chart; the same numbers are in the table below.`}>
          {shown.map((s, i) => {
            const y = i * ROW;
            return (
              <g key={s.label}>
                <title>{`${s.label}: ${formatINR(s.value)} (${share(s.value)})`}</title>
                <rect x="0" y={y} width={W} height={ROW} fill="transparent" />
                <text x="0" y={y + 16} fontSize="13">{clip(s.label)}</text>
                <text x={W} y={y + 16} fontSize="13" textAnchor="end" fontWeight="600">
                  {formatCompact(s.value)} <tspan className="muted-text" fontWeight="400">· {share(s.value)}</tspan>
                </text>
                <path className="c1" d={barPath(0, Math.max((s.value / max) * W, 2), y + 24)} />
              </g>
            );
          })}
          <line className="axis" x1="0.5" x2="0.5" y1="20" y2={shown.length * ROW - 4} />
        </svg>
      )}
    </ChartFrame>
  );
}

/** Gain and loss bars growing right and left from a zero line. Sign and word are written on every bar. */
export function PnlChart({ id, title, bars }: { id: string; title: string; bars: PnlBar[] }) {
  const priced = bars.filter((b): b is PnlBar & { pnl: number } => b.pnl !== null);
  const unpriced = bars.filter((b) => b.pnl === null);
  const maxGain = Math.max(...priced.map((b) => b.pnl), 0);
  const maxLoss = Math.max(...priced.map((b) => -b.pnl), 0);
  const span = maxGain + maxLoss || 1;
  const zero = (maxLoss / span) * W;
  const table = (
    <table>
      <thead>
        <tr>
          <th scope="col">Script</th>
          <th scope="col" className="num">Invested</th>
          <th scope="col" className="num">Gain or loss</th>
        </tr>
      </thead>
      <tbody>
        {bars.map((b) => (
          <tr key={b.label}>
            <th scope="row">{b.label}</th>
            <td className="num">{formatINR(b.invested)}</td>
            <td className="num">{b.pnl === null ? "No price" : <Signed amount={b.pnl} />}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  const word = (pnl: number) => (Math.round(pnl) === 0 ? "no gain or loss" : pnl > 0 ? "gain" : "loss");
  const signed = (pnl: number) => `${pnl > 0 ? "+" : ""}${formatINR(pnl)} ${word(pnl)}`;
  return (
    <ChartFrame
      id={id} title={title} table={table}
      note={unpriced.length > 0 ? `Not drawn, because there is no price: ${unpriced.map((b) => b.label).join(", ")}.` : undefined}
    >
      {priced.length === 0 ? (
        <NoData>No holding has a price yet, so there is no gain or loss to draw.</NoData>
      ) : (
        <svg viewBox={`0 0 ${W} ${priced.length * ROW}`} role="img" aria-label={`${title}. Bar chart; gains grow to the right of the zero line and losses to the left. The same numbers are in the table below.`}>
          {priced.map((b, i) => {
            const y = i * ROW;
            const end = zero + (b.pnl / span) * W;
            return (
              <g key={b.label}>
                <title>{`${b.label}: ${signed(b.pnl)}`}</title>
                <rect x="0" y={y} width={W} height={ROW} fill="transparent" />
                <text x="0" y={y + 16} fontSize="13">{clip(b.label)}</text>
                <text x={W} y={y + 16} fontSize="13" textAnchor="end" fontWeight="600">{signed(b.pnl)}</text>
                {Math.round(b.pnl) !== 0 ? <path className={b.pnl > 0 ? "pos" : "neg"} d={barPath(zero, Math.abs(end - zero) < 2 ? zero + Math.sign(b.pnl) * 2 : end, y + 24)} /> : null}
              </g>
            );
          })}
          <line className="axis" x1={Math.min(Math.max(zero, 0.5), W - 0.5)} x2={Math.min(Math.max(zero, 0.5), W - 0.5)} y1="20" y2={priced.length * ROW - 4} />
        </svg>
      )}
    </ChartFrame>
  );
}

/** One small line chart per property: value against time, with the first and last values written on it. */
export function ValueHistoryChart({ id, title, series }: { id: string; title: string; series: PropertySeries[] }) {
  const H = 150;
  const pad = { left: 6, right: 6, top: 26, bottom: 22 };
  const table = (
    <table>
      <thead>
        <tr>
          <th scope="col">Property</th>
          <th scope="col">Date</th>
          <th scope="col">What</th>
          <th scope="col" className="num">Value</th>
        </tr>
      </thead>
      <tbody>
        {series.flatMap((s) =>
          s.points.map((p, i) => (
            <tr key={`${s.id}-${i}`}>
              <th scope="row">{s.property}</th>
              <td>{formatDate(p.date)}</td>
              <td>{p.source}</td>
              <td className="num">{formatINR(p.value)}</td>
            </tr>
          )),
        )}
      </tbody>
    </table>
  );
  return (
    <ChartFrame id={id} title={title} table={table} note="Buy price, then the values recorded in the Property History tab, then the current value.">
      {series.map((s) => {
        if (s.points.length < 2) {
          return (
            <div key={s.id}>
              <h3 className="small">{s.property}</h3>
              <NoData>Only one value is recorded ({formatINR(s.points[0]?.value ?? 0)}), so there is no line to draw.</NoData>
            </div>
          );
        }
        const xs = s.points.map((p) => isoToSerial(p.date) ?? 0);
        const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
        const top = Math.max(...s.points.map((p) => p.value), 1);
        const px = (x: number) => pad.left + (x1 === x0 ? 0.5 : (x - x0) / (x1 - x0)) * (W - pad.left - pad.right);
        const py = (v: number) => pad.top + (1 - v / top) * (H - pad.top - pad.bottom);
        const first = s.points[0]!;
        const last = s.points[s.points.length - 1]!;
        return (
          <div key={s.id} data-series={s.id}>
            <h3 className="small">{s.property}</h3>
            <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${s.property}: value from ${formatDate(first.date)} to ${formatDate(last.date)}. Line chart; the same numbers are in the table below.`}>
              <line className="grid" x1="0" x2={W} y1={py(top / 2)} y2={py(top / 2)} />
              <line className="axis" x1="0" x2={W} y1={py(0)} y2={py(0)} />
              <polyline className="line" points={s.points.map((p, i) => `${px(xs[i]!)},${py(p.value)}`).join(" ")} />
              {s.points.map((p, i) => (
                <g key={i}>
                  <title>{`${formatDate(p.date)} (${p.source}): ${formatINR(p.value)}`}</title>
                  <circle cx={px(xs[i]!)} cy={py(p.value)} r="12" fill="transparent" />
                  <circle className="dot" cx={px(xs[i]!)} cy={py(p.value)} r="4" />
                </g>
              ))}
              <text x="0" y={Math.max(py(first.value) - 10, 12)} fontSize="13" fontWeight="600">{formatCompact(first.value)}</text>
              <text x={W} y={Math.max(py(last.value) - 10, 12)} fontSize="13" fontWeight="600" textAnchor="end">{formatCompact(last.value)}</text>
              <text className="muted-text" x="0" y={H - 4} fontSize="12">{formatDate(first.date)}</text>
              <text className="muted-text" x={W} y={H - 4} fontSize="12" textAnchor="end">{formatDate(last.date)}</text>
            </svg>
          </div>
        );
      })}
    </ChartFrame>
  );
}
