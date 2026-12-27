// The sign-in error screen. Served by the Worker instead of the app; it holds no data.

const MESSAGES = {
  no_token: ["You are not signed in", "Sign in with one of the two allowed Google accounts, then try again."],
  bad_token: ["Your sign-in could not be checked", "Your sign-in may have expired. Try again to sign in afresh. If this keeps happening, ask the owner to check the Cloudflare Access settings."],
  not_allowed: ["This account is not allowed", "This app is private. Sign out of this Google account and sign in with an allowed one, or ask the owner to add you."],
  not_configured: ["The app is not set up yet", "Sign-in settings are missing. The owner needs to finish the steps in docs/setup.md."],
} as const;

export type SignInReason = keyof typeof MESSAGES;

export function signInErrorPage(status: number, reason: SignInReason): Response {
  const [title, next] = MESSAGES[reason];
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Sign-in problem - WealthTracker</title>
<style>
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",sans-serif;background:#f5f6f8;color:#1c2330;line-height:1.5}
main{max-width:28rem;margin:0 auto;padding:32px 16px}
h1{font-size:20px;margin:0 0 8px}
p{margin:0 0 16px}
a{display:inline-block;padding:12px 16px;border-radius:8px;background:#1d4ed8;color:#fff;font-weight:600;text-decoration:none}
a:focus-visible{outline:3px solid #1c2330;outline-offset:2px}
small{color:#556070}
</style>
</head>
<body>
<main>
<h1>${title}</h1>
<p>${next}</p>
<p><a href="/">Try again</a></p>
<small>WealthTracker</small>
</main>
</body>
</html>`;
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
    },
  });
}
