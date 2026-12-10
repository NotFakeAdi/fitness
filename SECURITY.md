# Security

## Reporting a vulnerability

Please report security problems privately through GitHub: **Security → Report a
vulnerability** on this repository (private vulnerability reporting). Do not
open a public issue for anything exploitable. Include steps to reproduce and the
affected URL or file. You will get a reply as soon as practical; please allow
time for a fix before disclosing.

## What is protected, and how

- **Your data stays on your device first.** Training, food and progress live in
  this browser's IndexedDB. Cloud sync (optional, Supabase) is a backup copy.
  Progress photos are never uploaded.
- **Row Level Security on every table.** A signed-in user can only read and
  write their own rows (`user_id = auth.uid()`), and only while their account
  is active. There is no delete policy for synced data (soft deletes only).
  Feedback, error and activity logs are insert-only for users and readable by
  admins only, with per-user rate limits and size caps in the database
  (`supabase/migrations/0004_security.sql`).
- **Secrets never reach the browser.** Only the Supabase URL and the anon /
  publishable key are public (`NEXT_PUBLIC_*`), which is safe because of RLS.
  The service-role key is a server-only environment variable; the modules that
  use it import `server-only`, so a client import fails the build.
- **Every server action re-checks the caller** with `auth.getUser()` (validated
  by Supabase Auth, never the cookie alone). Admin actions and loaders also
  require `role = 'admin'` and `status = 'active'` before the service-role
  client is created. Revoked users are banned in Supabase Auth and signed out
  by the proxy.
- **Redirects after sign-in** only go to same-origin relative paths.
- **HTTP security headers** (`next.config.ts`): Content-Security-Policy,
  HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy`,
  `Permissions-Policy` (camera only for this site, for barcode scanning),
  `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy: same-origin`.
- **Offline cache and shared devices.** The service worker never stores
  `/admin`, `/login`, `/reset-password`, `/auth/*`, `/api/*` or any
  `no-store` response, and signing out (or deleting the account) clears all of
  its caches. Signing out with "keep data on this device" intentionally keeps
  the local IndexedDB copy; choose "remove" on a shared device.

## Known trade-offs

- The CSP allows `'unsafe-inline'` for scripts and styles. A nonce-based CSP
  would force every page to render per request and break the static,
  offline-cached app shell. Third-party scripts, framing, plugins and
  connections to unlisted hosts are still blocked.
- Password brute-force protection relies on Supabase Auth's built-in rate
  limits (see below).
- Admin two-factor authentication (Supabase TOTP MFA) is a planned follow-up.

## Recommended Supabase settings (owner)

- Authentication → Providers → Email: minimum password length **8**,
  **leaked-password protection on** (HaveIBeenPwned check), "Confirm email" on.
- Authentication → Rate limits: keep the defaults or lower them (sign-in /
  sign-up / token refresh / email sends per hour).
- Authentication → URL configuration: Site URL = the production URL; redirect
  allow list = only `https://<prod-domain>/auth/callback` (plus localhost for
  development).
- Optional: CAPTCHA protection (Turnstile / hCaptcha) for sign-up and sign-in.
- Run every migration in `supabase/migrations` in order.
