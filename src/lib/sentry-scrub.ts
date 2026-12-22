// Remove anything sensitive from an error event before it leaves the app.
// Used by both the server and browser Sentry setup. Pure, so it is unit tested.
const SENSITIVE_KEY = /token|secret|password|passwd|authorization|signature|cookie|api[-_]?key|apikey|credential|refresh|code_verifier|^code$|service[-_]?role|dsn/i;
const SENSITIVE_HEADERS = ["authorization", "cookie", "set-cookie", "x-papr-signature", "x-papr-timestamp", "x-forwarded-for"];
const REDACTED = "[redacted]";

function scrubValue(v: unknown, depth = 0): unknown {
  if (depth > 6 || v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map((x) => scrubValue(x, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    out[k] = SENSITIVE_KEY.test(k) ? REDACTED : scrubValue(val, depth + 1);
  }
  return out;
}

/** Redact long token-like strings and URL query secrets inside free text (messages, breadcrumbs). */
export function scrubText(s: string): string {
  return s
    .replace(/([?&](?:code|token|access_token|refresh_token|state|key|apikey|secret)=)[^&\s]+/gi, `$1${REDACTED}`)
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/g, `Bearer ${REDACTED}`)
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]*/g, REDACTED) // JWTs
    .replace(/\b1\/\/[A-Za-z0-9_-]{20,}/g, REDACTED); // Google refresh tokens
}

type AnyEvent = {
  request?: { headers?: Record<string, string>; cookies?: unknown; data?: unknown; query_string?: unknown; url?: string };
  extra?: unknown; contexts?: unknown; user?: unknown; message?: string;
  exception?: { values?: { value?: string }[] };
  breadcrumbs?: { message?: string; data?: unknown }[];
  [k: string]: unknown;
};

export function scrubEvent<T extends object>(event: T): T {
  const e = event as unknown as AnyEvent;
  if (e.request) {
    delete e.request.cookies;
    delete e.request.data; // request bodies can hold webhook payloads and form values
    delete e.request.query_string;
    if (e.request.url) e.request.url = scrubText(e.request.url);
    if (e.request.headers) {
      for (const h of Object.keys(e.request.headers)) {
        if (SENSITIVE_HEADERS.includes(h.toLowerCase())) delete e.request.headers[h];
      }
    }
  }
  delete e.user; // no personal data: not even email or IP
  if (e.extra) e.extra = scrubValue(e.extra);
  if (e.contexts) e.contexts = scrubValue(e.contexts);
  if (e.message) e.message = scrubText(e.message);
  e.exception?.values?.forEach((v) => { if (v.value) v.value = scrubText(v.value); });
  e.breadcrumbs?.forEach((b) => { if (b.message) b.message = scrubText(b.message); if (b.data) b.data = scrubValue(b.data); });
  return event;
}
