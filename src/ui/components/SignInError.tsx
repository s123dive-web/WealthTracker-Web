import type { ApiError } from "../api";

/** Shown inside the app when /api answers 401 or 403, for example when the login expires. */
export function SignInError({ error }: { error: ApiError | null }) {
  const notAllowed = error?.status === 403;
  return (
    <main className="main">
      <div className="card center">
        <h1>{notAllowed ? "This account is not allowed" : "You are not signed in"}</h1>
        <p>
          {notAllowed
            ? "This app is private. Sign in with one of the two allowed Google accounts, or ask the owner to add you."
            : "Your sign-in is missing or has expired. Reload to sign in again. Anything you had typed was not saved."}
        </p>
        <button type="button" className="button primary" onClick={() => window.location.reload()}>
          Try again
        </button>
      </div>
    </main>
  );
}
