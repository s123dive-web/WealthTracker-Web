// App state, held in memory only. A reload of the page reads everything from the Sheet again.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Snapshot } from "../money";
import { api, ApiError, type ApiData } from "./api";

export interface AppState {
  phase: "loading" | "ready" | "error" | "signin";
  data: Snapshot | null;
  today: string;
  demo: boolean;
  /** When the data on screen was read from the Sheet. */
  loadedAt: Date | null;
  /** The last load or save could not reach Google Sheets. Editing is off until a refresh works. */
  unreachable: boolean;
  refreshing: boolean;
  error: ApiError | null;
  /** A short confirmation, such as "Saved". */
  notice: string | null;
}

export interface AppActions {
  refresh: () => Promise<void>;
  /** Takes fresh data returned by a save. */
  accept: (reply: ApiData, notice?: string) => void;
  /** Tells the app that a save failed, so it can switch to the sign-in screen or turn editing off. */
  reportFailure: (error: ApiError) => void;
  clearNotice: () => void;
}

const initial: AppState = {
  phase: "loading", data: null, today: "", demo: false, loadedAt: null, unreachable: false, refreshing: false, error: null, notice: null,
};

const Context = createContext<(AppState & AppActions) | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(initial);
  const started = useRef(false);

  const refresh = useCallback(async () => {
    setState((s) => ({ ...s, refreshing: true, phase: s.data ? s.phase : "loading", notice: null }));
    try {
      const reply = await api.load();
      setState((s) => ({
        ...s, phase: "ready", data: reply.data, today: reply.today, demo: reply.demo, loadedAt: new Date(), unreachable: false,
        refreshing: false, error: null,
      }));
    } catch (caught) {
      const error = caught instanceof ApiError ? caught : new ApiError(0, "network", "Something went wrong. Try again.");
      setState((s) => {
        if (error.isSignIn) return { ...s, phase: "signin", error, refreshing: false };
        // With data already on screen, keep it and turn editing off. Without data, show the error state.
        return s.data ? { ...s, unreachable: true, error, refreshing: false } : { ...s, phase: "error", error, refreshing: false };
      });
    }
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void refresh();
  }, [refresh]);

  const actions = useMemo<AppActions>(
    () => ({
      refresh,
      accept: (reply, notice) =>
        setState((s) => ({
          ...s, phase: "ready", data: reply.data, today: reply.today, demo: reply.demo, loadedAt: new Date(), unreachable: false,
          error: null, notice: notice ?? null,
        })),
      reportFailure: (error) =>
        setState((s) => {
          if (error.isSignIn) return { ...s, phase: "signin", error };
          return error.isUnreachable ? { ...s, unreachable: true, error } : s;
        }),
      clearNotice: () => setState((s) => (s.notice ? { ...s, notice: null } : s)),
    }),
    [refresh],
  );

  return <Context.Provider value={{ ...state, ...actions }}>{children}</Context.Provider>;
}

export function useApp(): AppState & AppActions {
  const value = useContext(Context);
  if (!value) throw new Error("useApp must be used inside AppProvider");
  return value;
}

/** The loaded data. Only call from screens that render after loading. */
export function useData(): Snapshot {
  const { data } = useApp();
  if (!data) throw new Error("data is not loaded");
  return data;
}
