import { headers } from 'next/headers'

// Used when no proxy header identifies the client. Every such visitor then shares one bucket.
export const UNKNOWN_CLIENT_IP = 'unknown'

// The rightmost X-Forwarded-For entry is the one the trusted reverse proxy appended. Earlier entries
// come from the client and can be forged. Without that proxy, see docs/deployment.md.
export function clientIpFrom(get: (name: string) => string | null | undefined): string {
  const forwarded = get('x-forwarded-for')
  if (forwarded) {
    const entries = forwarded
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean)
    const rightmost = entries.at(-1)
    if (rightmost) {
      return rightmost
    }
  }
  const realIp = get('x-real-ip')?.trim()
  if (realIp) {
    return realIp
  }
  return UNKNOWN_CLIENT_IP
}

// The client IP of the current request. Only server actions and route handlers may call this.
export async function requestClientIp(): Promise<string> {
  const requestHeaders = await headers()
  return clientIpFrom((name) => requestHeaders.get(name))
}
