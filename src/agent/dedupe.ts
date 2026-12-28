import { haversineKm } from '@/lib/geo/distance'

export const DUPLICATE_WINDOW_MS = 30 * 60 * 1000
export const DUPLICATE_VENUE_KM = 0.3

// One event from a source, before it is stored. `externalId` is the provider's own id, without the prefix.
export type DedupeCandidate = {
  provider: 'ticketmaster' | 'ics' | 'socrata'
  externalId: string
  title: string
  startsAt: Date
  venueName: string | null
  latitude: number | null
  longitude: number | null
}

// An agent row already in the database, in any status.
export type ExistingAgentEvent = DedupeCandidate & { id: string }

// Lowercase ASCII words separated by single spaces. Accents and punctuation do not count.
export function normalizeTitle(title: string): string {
  return title
    .normalize('NFKD')
    .replace(/[\u0300-\u036F]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function venuesMatch(a: DedupeCandidate, b: DedupeCandidate): boolean {
  const nameA = a.venueName ? normalizeTitle(a.venueName) : ''
  const nameB = b.venueName ? normalizeTitle(b.venueName) : ''
  if (nameA !== '' && nameA === nameB) {
    return true
  }
  if (a.latitude !== null && a.longitude !== null && b.latitude !== null && b.longitude !== null) {
    const distance = haversineKm(
      { lat: a.latitude, lng: a.longitude },
      { lat: b.latitude, lng: b.longitude },
    )
    return distance <= DUPLICATE_VENUE_KM
  }
  return false
}

// Two events are the same when the titles match, the starts are within 30 minutes, and the venues match.
export function isDuplicate(a: DedupeCandidate, b: DedupeCandidate): boolean {
  const title = normalizeTitle(a.title)
  if (title === '' || title !== normalizeTitle(b.title)) {
    return false
  }
  if (Math.abs(a.startsAt.getTime() - b.startsAt.getTime()) > DUPLICATE_WINDOW_MS) {
    return false
  }
  return venuesMatch(a, b)
}

// Decides what one ingest run writes. Existing rows win over candidates, and earlier candidates win
// over later ones. A candidate with an exact external id is an update. A duplicate is not inserted:
// its provider is recorded on the winner's also_listed_by instead.
export function planIngest<T extends DedupeCandidate>(
  candidates: readonly T[],
  existing: readonly ExistingAgentEvent[],
): {
  inserts: Array<{ candidate: T; alsoListedBy: string[] }>
  alsoListedAdds: Array<{ id: string; provider: string }>
} {
  const inserts: Array<{ candidate: T; alsoListedBy: string[] }> = []
  const alsoListedAdds: Array<{ id: string; provider: string }> = []
  const plannedKeys = new Set<string>()
  for (const candidate of candidates) {
    const key = `${candidate.provider}:${candidate.externalId}`
    if (plannedKeys.has(key)) {
      continue
    }
    if (existing.some((row) => `${row.provider}:${row.externalId}` === key)) {
      plannedKeys.add(key)
      inserts.push({ candidate, alsoListedBy: [] })
      continue
    }
    const match = existing.find((row) => isDuplicate(candidate, row))
    if (match) {
      if (match.provider !== candidate.provider) {
        alsoListedAdds.push({ id: match.id, provider: candidate.provider })
      }
      continue
    }
    const planned = inserts.find((insert) => isDuplicate(candidate, insert.candidate))
    if (planned) {
      if (
        planned.candidate.provider !== candidate.provider &&
        !planned.alsoListedBy.includes(candidate.provider)
      ) {
        planned.alsoListedBy.push(candidate.provider)
      }
      continue
    }
    plannedKeys.add(key)
    inserts.push({ candidate, alsoListedBy: [] })
  }
  return { inserts, alsoListedAdds }
}
