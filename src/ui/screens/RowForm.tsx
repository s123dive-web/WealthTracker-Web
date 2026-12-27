import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  accountCalc, checkField, FIXED_LISTS, formatDate, formatINR, formatPct, formatPlain, formatRate, holdingCalc, metalCalc, MIN_DATE, newRowId,
  realEstateCalc,
  type Account, type FieldDef, type FieldErrors, type Holding, type Metal, type RealEstate, type Snapshot, type TabDef,
} from "../../money";
import { api, ApiError } from "../api";
import { Banner, Signed } from "../components/common";
import { href, navigate } from "../router";
import { useApp, useData } from "../store";

type Row = Record<string, unknown> & { id: string };
type Texts = Record<string, string>;

const NUMBER_KINDS = new Set(["amount", "signedAmount", "positive", "fraction"]);

function toText(value: unknown): string {
  if (value === null || value === undefined) return "";
  return typeof value === "number" ? formatPlain(value) : String(value);
}

function defaults(tab: TabDef, today: string): Texts {
  const texts: Texts = {};
  for (const def of tab.fields) {
    texts[def.key] = def.kind === "enum" && def.required ? (def.options?.[0] ?? "") : "";
  }
  if (tab.key === "entries") texts.entryDate = today;
  if (tab.key === "holdings") texts.status = "Active";
  return texts;
}

/** Turns what was typed into the value the API expects. Text that is not a number stays text, so the field error can say so. */
function toValue(def: FieldDef, text: string): unknown {
  const trimmed = text.trim();
  if (NUMBER_KINDS.has(def.kind)) {
    if (trimmed === "") return def.kind === "positive" ? Number.NaN : 0;
    const cleaned = trimmed.replace(/[₹,\s]/g, "");
    return /^-?\d+(\.\d+)?$/.test(cleaned) ? Number(cleaned) : Number.NaN;
  }
  if (def.kind === "carat") return trimmed === "" ? null : Number(trimmed);
  return def.kind === "notes" ? text : trimmed;
}

function Facts({ tab, row, data }: { tab: TabDef; row: Row; data: Snapshot }) {
  const lines: [string, ReactNode][] = [];
  if (tab.key === "holdings") {
    const h = row as unknown as Holding;
    const c = holdingCalc(h, data.rates.USDINR);
    lines.push(
      ["Live quote", h.liveQuote === null ? "No live price" : `${h.currency === "USD" ? "$" : "₹"}${formatPlain(h.liveQuote)}`],
      ["Price used", c.priceUsed === 0 ? "No price" : `${formatRate(c.priceUsed)} (${c.priceSource})`],
      ["Invested", formatINR(c.invested)],
      ["Current value", c.priceUsed === 0 ? "No price" : formatINR(c.currentValue)],
      ["Gain or loss", c.priceUsed === 0 ? "No price" : <Signed amount={c.pnl} pct={formatPct(c.pnlPct)} />],
    );
  }
  if (tab.key === "accounts") {
    const c = accountCalc(row as unknown as Account);
    lines.push(["MF gain or loss", <Signed amount={c.mfGain} pct={formatPct(c.mfGainPct)} />]);
  }
  if (tab.key === "metals") {
    const c = metalCalc(row as unknown as Metal, data.rates);
    lines.push(
      ["Rate per gram", c.rate === null ? "No rate" : formatINR(c.rate)],
      ["Estimated value", c.rate === null ? "No rate" : formatINR(c.estimatedValue)],
      ["Gain or loss", c.rate === null ? "No rate" : <Signed amount={c.gain} />],
    );
  }
  if (tab.key === "realEstate") {
    const c = realEstateCalc(row as unknown as RealEstate);
    lines.push(["Gain or loss", <Signed amount={c.gain} pct={formatPct(c.gainPct)} />]);
  }
  if (tab.hasLastUpdated) lines.push(["Last updated", formatDate(String(row.lastUpdated ?? "")) || "Not recorded"]);
  if (lines.length === 0) return null;
  return (
    <section className="card" aria-labelledby="facts-title">
      <h2 id="facts-title">From the Sheet</h2>
      <dl className="facts">
        {lines.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function RowForm({ tab, id }: { tab: TabDef; id: string }) {
  const data = useData();
  const app = useApp();
  const isNew = id === "new";
  const rows = data[tab.key] as unknown as Row[];
  const current = isNew ? undefined : rows.find((r) => r.id === id);

  // The row as it was when the form opened. A save is refused if the Sheet no longer matches it (S5).
  const [loaded, setLoaded] = useState<Row | undefined>(current);
  const [texts, setTexts] = useState<Texts>(() =>
    current ? Object.fromEntries(tab.fields.map((d) => [d.key, toText(current[d.key])])) : defaults(tab, app.today),
  );
  const [newId] = useState(() => {
    let candidate = newRowId();
    while (rows.some((r) => r.id === candidate)) candidate = newRowId();
    return candidate;
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState<"save" | "delete" | "reload" | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const historyCount = useMemo(
    () => (tab.key === "realEstate" ? data.propertyHistory.filter((p) => p.propertyId === id).length : 0),
    [data, tab.key, id],
  );
  const name = (loaded?.[tab.nameField] as string | undefined) ?? "";
  const locked = busy !== null;
  const editingOff = app.unreachable;
  const back = href(tab.slug);

  if (!isNew && !loaded) {
    return (
      <div className="card center">
        <h1>This row is not in the Sheet</h1>
        <p>It may have been deleted. Go back to the list to see the latest rows.</p>
        <a className="button primary" href={back}>Back to {tab.title.toLowerCase()}</a>
      </div>
    );
  }

  const set = (key: string, value: string) => setTexts((t) => ({ ...t, [key]: value }));

  function validate(): { values: Row; errors: FieldErrors } {
    const values: Row = { id: isNew ? newId : id };
    const found: FieldErrors = {};
    for (const def of tab.fields) {
      const value = toValue(def, texts[def.key] ?? "");
      values[def.key] = value;
      const error = checkField(def, value, app.today);
      if (error) found[def.key] = error;
    }
    if (tab.key === "metals" && values.metal === "Gold" && values.carat === null) found.carat = "Choose the carat for gold.";
    return { values, errors: found };
  }

  function fail(caught: unknown) {
    const error = caught instanceof ApiError ? caught : new ApiError(0, "network", "Something went wrong. Nothing was saved. Try again.");
    setFailure(error);
    setErrors(error.fields ?? {});
    app.reportFailure(error);
    setBusy(null);
    window.scrollTo(0, 0);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (locked || editingOff) return;
    const { values, errors: found } = validate();
    setErrors(found);
    setFailure(null);
    if (Object.keys(found).length > 0) {
      window.scrollTo(0, 0);
      return;
    }
    setBusy("save");
    try {
      const reply = isNew ? await api.create(tab.slug, values) : await api.update(tab.slug, id, loaded, values);
      app.accept(reply, `Saved. The numbers below are fresh from the Sheet.`);
      navigate(tab.slug);
    } catch (caught) {
      fail(caught);
    }
  }

  async function remove() {
    if (locked || editingOff) return;
    setBusy("delete");
    setFailure(null);
    try {
      const reply = await api.remove(tab.slug, id, loaded, historyCount > 0);
      app.accept(reply, `Deleted “${name}”.`);
      navigate(tab.slug);
    } catch (caught) {
      fail(caught);
    }
  }

  /** After "Changed by someone else": load the Sheet's version into the form. What was typed is replaced only now. */
  async function reload() {
    setBusy("reload");
    try {
      const reply = await api.load();
      app.accept(reply);
      const fresh = (reply.data[tab.key] as unknown as Row[]).find((r) => r.id === id);
      setLoaded(fresh);
      if (fresh) setTexts(Object.fromEntries(tab.fields.map((d) => [d.key, toText(fresh[d.key])])));
      setFailure(null);
      setErrors({});
      setBusy(null);
    } catch (caught) {
      fail(caught);
    }
  }

  const errorCount = Object.keys(errors).length;
  const refOptions = (def: FieldDef) =>
    def.refTab === "accounts"
      ? data.accounts.map((a) => ({ value: a.id, label: `${a.account} (${a.owner})` }))
      : data.realEstate.map((r) => ({ value: r.id, label: r.property }));

  function control(def: FieldDef) {
    const inputId = `f-${def.key}`;
    const common = {
      id: inputId,
      className: "input",
      value: texts[def.key] ?? "",
      disabled: locked,
      "aria-invalid": errors[def.key] ? true : undefined,
      "aria-describedby": [def.hint ? `${inputId}-hint` : "", errors[def.key] ? `${inputId}-error` : ""].filter(Boolean).join(" ") || undefined,
    };
    if (def.kind === "enum" || def.kind === "ref" || def.kind === "carat") {
      const options =
        def.kind === "enum"
          ? (def.options ?? []).map((o) => ({ value: o, label: o }))
          : def.kind === "carat"
            ? FIXED_LISTS.carat.map((c) => ({ value: String(c), label: `${c} carat` }))
            : refOptions(def);
      return (
        <select {...common} onChange={(e) => set(def.key, e.target.value)}>
          {def.kind !== "enum" || !def.required ? <option value="">{def.kind === "carat" ? "None (silver)" : "Choose…"}</option> : null}
          {options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      );
    }
    if (def.kind === "notes") return <textarea {...common} maxLength={1000} onChange={(e) => set(def.key, e.target.value)} />;
    if (def.kind === "date") return <input {...common} type="date" min={MIN_DATE} max={app.today} onChange={(e) => set(def.key, e.target.value)} />;
    if (NUMBER_KINDS.has(def.kind)) {
      return <input {...common} type="text" inputMode="decimal" autoComplete="off" onChange={(e) => set(def.key, e.target.value)} />;
    }
    return <input {...common} type="text" maxLength={200} autoComplete="off" onChange={(e) => set(def.key, e.target.value)} />;
  }

  return (
    <>
      <div className="row between">
        <h1>{isNew ? `Add ${tab.singular}` : `Edit ${tab.singular}`}</h1>
        <a className="button small" href={back}>Cancel</a>
      </div>

      {failure ? (
        <Banner kind="error" role="alert" title={failure.code === "conflict" ? "Not saved" : "That did not work"}>
          <p>{failure.message}</p>
          {failure.code === "conflict" ? (
            <>
              <p>What you typed is still below. Reload replaces it with the Sheet’s latest values.</p>
              <div>
                <button type="button" className="button" onClick={() => void reload()} disabled={locked}>
                  {busy === "reload" ? "Reloading…" : "Reload"}
                </button>
              </div>
            </>
          ) : (
            <p>What you typed is still below.</p>
          )}
        </Banner>
      ) : errorCount > 0 ? (
        <Banner kind="error" role="alert" title={errorCount === 1 ? "1 field needs a change" : `${errorCount} fields need a change`}>
          <p>Fix the marked fields, then save again. Nothing was saved.</p>
        </Banner>
      ) : null}

      <form className="card form" onSubmit={(e) => void save(e)} noValidate>
        {tab.fields.map((def) => (
          <div className="field" key={def.key}>
            <label htmlFor={`f-${def.key}`}>
              {def.label}
              {def.header.endsWith("(₹)") ? " (₹)" : ""}
              {def.required || def.kind === "carat" ? "" : " (optional)"}
            </label>
            {control(def)}
            {def.hint ? <span className="hint" id={`f-${def.key}-hint`}>{def.hint}</span> : null}
            {errors[def.key] ? <span className="error" id={`f-${def.key}-error`}>{errors[def.key]}</span> : null}
          </div>
        ))}
        <div className="row">
          <button type="submit" className="button primary" disabled={locked || editingOff}>
            {busy === "save" ? "Saving…" : "Save"}
          </button>
          <a className="button" href={back}>Cancel</a>
        </div>
      </form>

      {!isNew && loaded ? <Facts tab={tab} row={current ?? loaded} data={data} /> : null}

      {!isNew ? (
        <section className="card" aria-labelledby="delete-title">
          <h2 id="delete-title">Delete</h2>
          {confirmingDelete ? (
            <>
              <p>
                Delete “{name}”? This removes the row from the Sheet.
                {historyCount > 0 ? ` It also deletes ${historyCount} value history row${historyCount === 1 ? "" : "s"} of this property.` : ""} This
                cannot be undone from the app.
              </p>
              <div className="row">
                <button type="button" className="button danger solid" onClick={() => void remove()} disabled={locked || editingOff}>
                  {busy === "delete" ? "Deleting…" : "Yes, delete"}
                </button>
                <button type="button" className="button" onClick={() => setConfirmingDelete(false)} disabled={locked}>Keep it</button>
              </div>
            </>
          ) : (
            <div>
              <button type="button" className="button danger" onClick={() => setConfirmingDelete(true)} disabled={locked || editingOff}>
                Delete this {tab.singular}
              </button>
            </div>
          )}
        </section>
      ) : null}
    </>
  );
}
