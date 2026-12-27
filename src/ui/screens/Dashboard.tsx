import { allocationByClass, compareSummary, dataChecks, formatCompact, formatINR, loansOutstanding, totals, type TotalKey } from "../../money";
import { BarChart } from "../components/charts";
import { Banner } from "../components/common";
import { href } from "../router";
import { useApp, useData } from "../store";

const ASSET_LINES: [TotalKey, string][] = [
  ["stocksCurrentValue", "Stocks"],
  ["mfCurrentValue", "Mutual funds"],
  ["cashReserved", "Cash reserved"],
  ["bankBalances", "Bank balances"],
  ["metalsEstimatedValue", "Metals"],
  ["realEstateCurrentValue", "Real estate"],
];
const LIABILITY_LINES: [TotalKey, string][] = [
  ["bankLoans", "Bank loans"],
  ["personalBorrowing", "Personal borrowing"],
];

function Figure({ label, amount, testId }: { label: string; amount: number; testId: string }) {
  return (
    <div className="card">
      <p className="figure-label">{label}</p>
      <p className="figure" data-testid={testId}>{formatCompact(amount)}</p>
      <p className="muted small" data-testid={`${testId}-exact`}>{formatINR(amount)}</p>
    </div>
  );
}

export function Dashboard() {
  const data = useData();
  const { today, refresh, refreshing, loadedAt } = useApp();
  const t = totals(data);
  const warnings = compareSummary(t, data.summary);
  const hits = dataChecks(data, today);
  const isEmpty = [data.accounts, data.holdings, data.entries, data.personalLoans, data.metals, data.realEstate].every((rows) => rows.length === 0);

  return (
    <>
      <div className="row between">
        <h1>Dashboard</h1>
        <button type="button" className="button primary" onClick={() => void refresh()} disabled={refreshing}>
          {refreshing ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      <section className="figures" aria-label="Net worth">
        <Figure label="Net worth today" amount={t.netWorthToday} testId="net-worth-today" />
        <Figure label="Net worth with projections" amount={t.netWorthWithProjections} testId="net-worth-projections" />
      </section>
      {loadedAt ? (
        <p className="muted small">
          Read from the Sheet at {loadedAt.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}.
        </p>
      ) : null}

      {isEmpty ? (
        <Banner kind="ok" title="The Sheet has no rows yet">
          <p>Open a screen from the menu and add the first row.</p>
        </Banner>
      ) : null}

      {warnings.length > 0 ? (
        <Banner kind="warn" role="alert" title={data.summary === null ? "The Summary tab could not be read" : "The app's totals differ from the Summary tab"}>
          <p>
            {data.summary === null
              ? "The app is using its own totals. Check that the Sheet still has a tab named Summary."
              : "The app shows its own totals. Check these lines in the Sheet's Summary tab:"}
          </p>
          {data.summary !== null ? (
            <ul data-testid="summary-warnings">
              {warnings.map((w) => (
                <li key={w.key}>
                  {w.kind === "missing"
                    ? `${w.label}: not found in the Summary tab (app: ${formatINR(w.app)}).`
                    : `${w.label}: app ${formatINR(w.app)}, Summary tab ${formatINR(w.sheet ?? 0)}.`}
                </li>
              ))}
            </ul>
          ) : null}
        </Banner>
      ) : null}

      {hits.length > 0 ? (
        <Banner kind="warn">
          <p>
            <a href={href("checks")}>{hits.length === 1 ? "1 row to check" : `${hits.length} rows to check`}</a>
          </p>
        </Banner>
      ) : null}

      <section className="card" aria-labelledby="assets-liabilities">
        <h2 id="assets-liabilities">Assets against liabilities</h2>
        <table>
          <tbody>
            {ASSET_LINES.map(([key, label]) => (
              <tr key={key}>
                <th scope="row">{label}</th>
                <td className="num">{formatINR(t[key])}</td>
              </tr>
            ))}
            <tr className="total">
              <th scope="row">Assets held today</th>
              <td className="num" data-testid="assets-held-today">{formatINR(t.assetsHeldToday)}</td>
            </tr>
            {LIABILITY_LINES.map(([key, label]) => (
              <tr key={key}>
                <th scope="row">{label}</th>
                <td className="num">{formatINR(t[key])}</td>
              </tr>
            ))}
            <tr className="total">
              <th scope="row">Liabilities</th>
              <td className="num" data-testid="liabilities">{formatINR(t.liabilities)}</td>
            </tr>
            <tr>
              <th scope="row">Projections (not held today)</th>
              <td className="num">{formatINR(t.projections)}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <BarChart id="allocation" title="Allocation by asset class" note="Assets held today." slices={allocationByClass(data)} valueHeader="Asset class" empty="No assets yet." />
      <BarChart id="loans-outstanding" title="Loans outstanding" note="Bank loans, and people we owe on balance." slices={loansOutstanding(data)} valueHeader="Loan" empty="Nothing is owed." />
    </>
  );
}
