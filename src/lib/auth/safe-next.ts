// Accepts only same-site paths for post-login redirects. Rejects protocol-relative
// (`//host`) and backslash variants that browsers may treat as another host.
export function safeNextPath(value: unknown, fallback = '/'): string {
  if (typeof value !== 'string') {
    return fallback
  }
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
    return fallback
  }
  if (/[\r\n]/.test(value)) {
    return fallback
  }
  return value
}
