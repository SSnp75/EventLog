// Accepts only same-site paths for post-login redirects. Rejects protocol-relative
// (`//host`) and backslash variants that browsers may treat as another host.
export function safeNextPath(value: unknown, fallback = '/'): string {
  if (typeof value !== 'string') {
    return fallback
  }
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
    return fallback
  }
  // WHATWG URL parsing strips tab, CR and LF inside a value, so `/<TAB>/host` resolves to `//host`.
  if (/[\x00-\x1f\x7f\\]/.test(value)) {
    return fallback
  }
  return value
}
