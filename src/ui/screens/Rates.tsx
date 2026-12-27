import { useState, type FormEvent } from "react";
import { checkRate, formatPlain, formatRate, RATE_KEYS, type RateKey } from "../../money";
import { api, ApiError } from "../api";
import { Banner } from "../components/common";
import { useApp, useData } from "../store";

const DESCRIPTIONS: Record<RateKey, string> = {
  Gold24: "Gold, 24 carat, per gram",
  Gold22: "Gold, 22 carat, per gram",
  Gold20: "Gold, 20 carat, per gram",
  Gold18: "Gold, 18 carat, per gram",
  Silver: "Silver, per gram",
  USDINR: "Rupees per US dollar",
};

export function Rates() {
  const { rates } = useData();
  const app = useApp();
  const [editing, setEditing] = useState<RateKey | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [saving, setSaving] = useState(false);

  function start(key: RateKey) {
    setEditing(key);
    setText(rates[key] === null ? "" : formatPlain(rates[key]));
    setError(null);
    setFailure(null);
    app.clearNotice();
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!editing || saving || app.unreachable) return;
    const cleaned = text.trim().replace(/[₹,\s]/g, "");
    const rate = /^\d+(\.\d+)?$/.test(cleaned) ? Number(cleaned) : Number.NaN;
    const problem = checkRate(rate);
    setError(problem);
    setFailure(null);
    if (problem) return;
    setSaving(true);
    try {
      const reply = await api.setRate(editing, rates[editing], rate);
      app.accept(reply, `Saved the ${editing} rate.`);
      setEditing(null);
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : new ApiError(0, "network", "Something went wrong. Nothing was saved. Try again.");
      setFailure(apiError);
      setError(apiError.fields?.rate ?? null);
      app.reportFailure(apiError);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <h1>Rates</h1>
      <p className="muted small">Rates are in rupees. Metals use them to estimate value; USDINR converts dollar prices.</p>
      {failure ? (
        <Banner kind="error" role="alert" title="Not saved">
          <p>{failure.message}</p>
          {failure.code === "conflict" ? (
            <div>
              <button type="button" className="button" onClick={() => { setEditing(null); setFailure(null); void app.refresh(); }}>Reload</button>
            </div>
          ) : (
            <p>What you typed is still there.</p>
          )}
        </Banner>
      ) : null}
      <ul className="list" aria-label="Rates">
        {RATE_KEYS.map((key) => {
          const rate = rates[key];
          return (
            <li key={key} className="card" data-rate={key}>
              {editing === key ? (
                <form className="form" onSubmit={(e) => void save(e)} noValidate>
                  <div className="field">
                    <label htmlFor="rate-input">{key} rate (₹)</label>
                    <input
                      id="rate-input" className="input" type="text" inputMode="decimal" autoComplete="off" value={text} disabled={saving}
                      aria-invalid={error ? true : undefined} aria-describedby={error ? "rate-error" : "rate-hint"}
                      onChange={(e) => setText(e.target.value)} autoFocus
                    />
                    <span className="hint" id="rate-hint">{DESCRIPTIONS[key]}</span>
                    {error ? <span className="error" id="rate-error">{error}</span> : null}
                  </div>
                  <div className="row">
                    <button type="submit" className="button primary" disabled={saving || app.unreachable}>{saving ? "Saving…" : "Save"}</button>
                    <button type="button" className="button" onClick={() => setEditing(null)} disabled={saving}>Cancel</button>
                  </div>
                </form>
              ) : (
                <div className="row between">
                  <div>
                    <strong>{key}</strong>
                    <p className="muted small">{DESCRIPTIONS[key]}</p>
                  </div>
                  <div className="row">
                    <strong data-testid={`rate-${key}`}>{rate === null ? "No rate" : formatRate(rate)}</strong>
                    {key === "USDINR" ? (
                      <span className="muted small">Set by the Sheet</span>
                    ) : (
                      <button type="button" className="button small" onClick={() => start(key)} disabled={app.unreachable} aria-label={`Edit ${key}`}>
                        Edit
                      </button>
                    )}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
