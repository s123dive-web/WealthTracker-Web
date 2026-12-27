// How each data tab is shown in a list: the card text, what search looks at, and the sort choices.

import type { ReactNode } from "react";
import {
  accountCalc, formatDate, formatINR, formatPct, formatPlain, holdingCalc, metalCalc, realEstateCalc,
  type Account, type Entry, type Holding, type Metal, type PersonalLoan, type RealEstate, type Snapshot, type TabKey,
} from "../money";
import { Signed } from "./components/common";

export interface CardView {
  name: string;
  tag?: string;
  facts: string;
  amount: ReactNode;
  note?: ReactNode;
}

export interface SortChoice<R> {
  key: string;
  label: string;
  value: (row: R, data: Snapshot) => string | number;
}

export interface TabView<R> {
  card: (row: R, data: Snapshot) => CardView;
  /** Text that the search box looks in. */
  search: (row: R, data: Snapshot) => string;
  sorts: SortChoice<R>[];
}

const join = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" · ");
const accountOf = (data: Snapshot, id: string) => data.accounts.find((a) => a.id === id);
const updated = <R extends { lastUpdated: string }>(): SortChoice<R> => ({ key: "updated", label: "Last updated", value: (r) => r.lastUpdated });

/** Who owes whom, in words. Positive means the family owes. */
export function borrowingText(net: number): string {
  if (Math.round(net) === 0) return "Settled";
  return net > 0 ? `We owe ${formatINR(net)}` : `Owed to us ${formatINR(-net)}`;
}

const holdings: TabView<Holding> = {
  card(h, data) {
    const c = holdingCalc(h, data.rates.USDINR);
    const account = accountOf(data, h.accountId);
    const noPrice = c.priceUsed === 0;
    return {
      name: h.script,
      tag: noPrice ? "No price" : c.priceSource,
      facts: join(account ? `${account.account} (${account.owner})` : "Account missing", `Qty ${formatPlain(h.qty)}`, h.label),
      amount: noPrice ? "No price" : formatINR(c.currentValue),
      note: noPrice ? `Invested ${formatINR(c.invested)}` : <Signed amount={c.pnl} pct={formatPct(c.pnlPct)} />,
    };
  },
  search: (h, data) => join(h.script, h.label, h.status, h.priceSymbol, accountOf(data, h.accountId)?.account, accountOf(data, h.accountId)?.owner),
  sorts: [
    { key: "name", label: "Script", value: (h) => h.script.toLowerCase() },
    { key: "value", label: "Current value", value: (h, d) => holdingCalc(h, d.rates.USDINR).currentValue },
    { key: "pnl", label: "Gain or loss", value: (h, d) => holdingCalc(h, d.rates.USDINR).pnl },
    updated(),
  ],
};

const accounts: TabView<Account> = {
  card(a) {
    const c = accountCalc(a);
    return {
      name: a.account,
      tag: a.type,
      facts: join(a.owner, a.cashReserved ? `Cash ${formatINR(a.cashReserved)}` : null),
      amount: formatINR(a.mfCurrentValue + a.cashReserved),
      note: a.mfInvested > 0 ? <Signed amount={c.mfGain} pct={formatPct(c.mfGainPct)} /> : "Cash and funds",
    };
  },
  search: (a) => join(a.account, a.owner, a.type),
  sorts: [
    { key: "name", label: "Account", value: (a) => a.account.toLowerCase() },
    { key: "owner", label: "Owner", value: (a) => a.owner.toLowerCase() },
    { key: "value", label: "Value", value: (a) => a.mfCurrentValue + a.cashReserved },
    updated(),
  ],
};

const entries: TabView<Entry> = {
  card: (e) => ({
    name: e.name,
    tag: e.type === "liability" ? "Liability" : "Asset",
    facts: join(e.category, e.entryDate ? `Entered ${formatDate(e.entryDate)}` : null),
    amount: formatINR(e.currentValue),
    note: e.type === "liability" ? "owed" : e.category === "Future Projections" ? "expected" : "held",
  }),
  search: (e) => join(e.name, e.category, e.type, e.notes),
  sorts: [
    { key: "name", label: "Name", value: (e) => e.name.toLowerCase() },
    { key: "category", label: "Category", value: (e) => e.category },
    { key: "value", label: "Current value", value: (e) => e.currentValue },
    updated(),
  ],
};

const personalLoans: TabView<PersonalLoan> = {
  card: (p) => ({
    name: p.person,
    facts: join(p.type, p.relation, p.comment),
    amount: borrowingText(p.taken - p.given),
    note: `Taken ${formatINR(p.taken)}, given ${formatINR(p.given)}`,
  }),
  search: (p) => join(p.person, p.type, p.relation, p.comment),
  sorts: [
    { key: "name", label: "Person", value: (p) => p.person.toLowerCase() },
    { key: "value", label: "Taken less given", value: (p) => p.taken - p.given },
    updated(),
  ],
};

const metals: TabView<Metal> = {
  card(m, data) {
    const c = metalCalc(m, data.rates);
    return {
      name: m.item,
      tag: m.metal === "Gold" && m.carat ? `Gold ${m.carat}` : m.metal,
      facts: join(`${formatPlain(m.weight)} g`, m.reduction ? `${formatPlain(m.reduction * 100)}% reduction` : null),
      amount: c.rate === null ? "No rate" : formatINR(c.estimatedValue),
      note: c.rate === null ? "Add the rate on the Rates screen" : m.buyPrice > 0 ? <Signed amount={c.gain} /> : "No buy price",
    };
  },
  search: (m) => join(m.item, m.metal, m.carat ? String(m.carat) : null),
  sorts: [
    { key: "name", label: "Item", value: (m) => m.item.toLowerCase() },
    { key: "value", label: "Estimated value", value: (m, d) => metalCalc(m, d.rates).estimatedValue },
    { key: "weight", label: "Weight", value: (m) => m.weight },
    updated(),
  ],
};

const realEstate: TabView<RealEstate> = {
  card(r) {
    const c = realEstateCalc(r);
    return {
      name: r.property,
      tag: r.type,
      facts: join(r.buyDate ? `Bought ${formatDate(r.buyDate)}` : null, `for ${formatINR(r.buyPrice)}`),
      amount: formatINR(r.currentValue),
      note: r.buyPrice > 0 ? <Signed amount={c.gain} pct={formatPct(c.gainPct)} /> : "No buy price",
    };
  },
  search: (r) => join(r.property, r.type, r.notes),
  sorts: [
    { key: "name", label: "Property", value: (r) => r.property.toLowerCase() },
    { key: "value", label: "Current value", value: (r) => r.currentValue },
    updated(),
  ],
};

export const TAB_VIEWS = { holdings, accounts, entries, personalLoans, metals, realEstate } as unknown as Record<
  Exclude<TabKey, "propertyHistory">,
  TabView<{ id: string }>
>;
