import { useEffect, useState, type ReactNode } from "react";
import {
  dataChecks, holdingsByAccount, holdingsByOwner, loansOutstanding, metalsByItem, pnlByScript, propertyValueHistory, TAB_KEYS, TABS, tabBySlug,
  type Snapshot, type TabKey,
} from "../money";
import { BarChart, PnlChart, ValueHistoryChart } from "./components/charts";
import { Banner } from "./components/common";
import { SignInError } from "./components/SignInError";
import { href, useRoute } from "./router";
import { Checks } from "./screens/Checks";
import { Dashboard } from "./screens/Dashboard";
import { DataScreen } from "./screens/DataScreen";
import { Rates } from "./screens/Rates";
import { RowForm } from "./screens/RowForm";
import { useApp } from "./store";

const SCREEN_TABS = TAB_KEYS.filter((k) => k !== "propertyHistory").map((k) => TABS[k]);
// Menu order follows the specification (R2).
const MENU_ORDER = ["holdings", "accounts", "entries", "personal-loans", "metals", "real-estate"];
const MENU_TABS = MENU_ORDER.map((slug) => SCREEN_TABS.find((t) => t.slug === slug)!);

function Menu({ current, open, checkCount }: { current: string; open: boolean; checkCount: number }) {
  const link = (slug: string, label: string, extra?: ReactNode) => (
    <li key={slug}>
      <a href={href(...(slug ? [slug] : []))} aria-current={current === slug ? "page" : undefined}>
        {label}
        {extra}
      </a>
    </li>
  );
  return (
    <nav id="menu" className="nav" aria-label="Screens" hidden={!open}>
      <ul>
        {link("", "Dashboard")}
        {MENU_TABS.map((t) => link(t.slug, t.title))}
        {link("rates", "Rates")}
        {link("checks", "Data to check", checkCount > 0 ? <span className="count">{checkCount}</span> : null)}
      </ul>
    </nav>
  );
}

/** The charts shown behind the "Charts" switch of a data screen (R4). */
function chartsFor(key: TabKey, today: string): ((data: Snapshot) => ReactNode) | undefined {
  if (key === "holdings") {
    return (data) => (
      <>
        <PnlChart id="pnl-by-script" title="Gain or loss by script" bars={pnlByScript(data)} />
        <BarChart id="holdings-by-owner" title="Holdings by owner" note="Current value of stock holdings." slices={holdingsByOwner(data)} valueHeader="Owner" empty="No holding has a value yet." />
        <BarChart id="holdings-by-account" title="Holdings by account" note="Current value of stock holdings." slices={holdingsByAccount(data)} valueHeader="Account" empty="No holding has a value yet." />
      </>
    );
  }
  if (key === "metals") {
    return (data) => <BarChart id="metals-by-item" title="Metals by item" note="Estimated value at today’s rates." slices={metalsByItem(data)} valueHeader="Item" empty="No item has a value yet. Check the Rates screen." />;
  }
  if (key === "realEstate") {
    return (data) => <ValueHistoryChart id="property-value-history" title="Property value history" series={propertyValueHistory(data, today)} />;
  }
  if (key === "entries" || key === "personalLoans") {
    return (data) => <BarChart id="loans-outstanding" title="Loans outstanding" note="Bank loans, and people we owe on balance." slices={loansOutstanding(data)} valueHeader="Loan" empty="Nothing is owed." />;
  }
  return undefined;
}

function Screen({ route }: { route: string[] }) {
  const { today } = useApp();
  const [first] = route;
  if (!first) return <Dashboard />;
  if (first === "rates" && route.length === 1) return <Rates />;
  if (first === "checks" && route.length === 1) return <Checks />;
  const tab = tabBySlug(first);
  if (tab && tab.key !== "propertyHistory") {
    if (route.length === 1) return <DataScreen key={tab.key} tab={tab} charts={chartsFor(tab.key, today)} />;
    if (route.length === 2) return <RowForm key={`${tab.key}/${route[1]}`} tab={tab} id={route[1]!} />;
  }
  return (
    <div className="card center">
      <h1>Screen not found</h1>
      <p>This address does not match a screen.</p>
      <a className="button primary" href={href()}>Go to the dashboard</a>
    </div>
  );
}

export function App() {
  const app = useApp();
  const route = useRoute();
  const [menuOpen, setMenuOpen] = useState(false);
  const routeKey = route.join("/");

  useEffect(() => {
    setMenuOpen(false);
    window.scrollTo(0, 0);
  }, [routeKey]);

  if (app.phase === "signin") return <SignInError error={app.error} />;

  const checkCount = app.data ? dataChecks(app.data, app.today).length : 0;

  return (
    <>
      {app.demo ? <div className="demo-banner" role="note">Demo mode: made-up numbers</div> : null}
      <header className="topbar">
        <a className="brand" href={href()}>WealthTracker</a>
        <button type="button" className="button small menu-button" aria-expanded={menuOpen} aria-controls="menu" onClick={() => setMenuOpen((o) => !o)}>
          {menuOpen ? "Close menu" : "Menu"}
        </button>
      </header>
      <div className="shell">
        <Menu current={route[0] ?? ""} open={menuOpen} checkCount={checkCount} />
        <main className="main">
          {app.phase === "loading" ? (
            <div className="card" role="status" aria-live="polite">
              <p className="figure-label">Loading from the Sheet…</p>
              <div className="skeleton" />
              <div className="skeleton" />
            </div>
          ) : null}

          {app.phase === "error" ? (
            <Banner kind="error" role="alert" title="The data could not be loaded">
              <p>{app.error?.message ?? "Something went wrong."}</p>
              <div>
                <button type="button" className="button primary" onClick={() => void app.refresh()} disabled={app.refreshing}>
                  {app.refreshing ? "Trying…" : "Retry"}
                </button>
              </div>
            </Banner>
          ) : null}

          {app.phase === "ready" && app.unreachable ? (
            <Banner kind="error" role="alert" title="Could not reach Google Sheets">
              <p>
                Google Sheets is not responding. Showing data from{" "}
                {app.loadedAt?.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) ?? "earlier"}. Editing is off until a retry
                works. Nothing you typed is lost.
              </p>
              <div>
                <button type="button" className="button" onClick={() => void app.refresh()} disabled={app.refreshing}>
                  {app.refreshing ? "Trying…" : "Retry"}
                </button>
              </div>
            </Banner>
          ) : null}

          {app.phase === "ready" && app.notice ? (
            <Banner kind="ok" role="status">
              <p>{app.notice}</p>
            </Banner>
          ) : null}

          {app.phase === "ready" ? <Screen route={route} /> : null}
        </main>
      </div>
    </>
  );
}
