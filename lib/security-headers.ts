/**
 * Response headers every page and API route gets (next.config.ts).
 *
 * No Content-Security-Policy yet: Firebase Auth, Sentry, Vercel Analytics and
 * the Vercel toolbar each need allowances that should be worked out in
 * report-only mode first. `frame-ancestors` is the one CSP directive that is
 * safe today, so it ships on its own.
 *
 * Pure data so it can be tested without loading the Next config.
 */
export type SecurityHeader = { key: string; value: string };

export const SECURITY_HEADERS: readonly SecurityHeader[] = [
  // Stop browsers guessing a content type (e.g. treating a JSON reply as HTML).
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Full URLs (share links, feed tokens in paths) never leave the site in Referer.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // No other site may frame the app (clickjacking). Both forms for older browsers.
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  // The app uses none of these; turn them off so injected code can't either.
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  },
  // HTTPS only for two years. No includeSubDomains: other subdomains of a
  // custom domain may not be HTTPS-ready, and that choice belongs to the owner.
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
];
