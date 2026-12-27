// Ranking for the general listing and the personal feed. Pure functions: no I/O, no Next or database imports.

export const REACTION_WEIGHTS = { going: 2, interested: 1, not_for_me: -2 } as const

export type Reaction = keyof typeof REACTION_WEIGHTS

// Caps how far one category can move a user's feed, in either direction.
export const AFFINITY_LIMIT = 6

// Score added to an event in one of the user's chosen categories.
export const INTEREST_BOOST = 3

export type RankableEvent = {
  id: string
  category: string
  startsAt: Date
  goingCount: number
  interestedCount: number
}

export type ReactionSignal = { eventId: string; category: string; reaction: Reaction }

export type UserSignals = {
  interests: readonly string[]
  reactions: readonly ReactionSignal[]
}

// Weight of a source's own 0..1 score (for example a provider's popularity rating) in popularity.
export const SOURCE_SCORE_WEIGHT = 5

export function popularity(
  event: Pick<RankableEvent, 'goingCount' | 'interestedCount'> & { sourceScore?: number | null },
): number {
  return (
    REACTION_WEIGHTS.going * event.goingCount +
    REACTION_WEIGHTS.interested * event.interestedCount +
    SOURCE_SCORE_WEIGHT * (event.sourceScore ?? 0)
  )
}

// Score for one user: interest boost, the category affinity, and the log of popularity.
export function personalScore<T extends RankableEvent>(
  event: T,
  interests: ReadonlySet<string>,
  affinity: ReadonlyMap<string, number>,
): number {
  return (
    (interests.has(event.category) ? INTEREST_BOOST : 0) +
    (affinity.get(event.category) ?? 0) +
    Math.log1p(popularity(event))
  )
}

// Sum of the reaction weights per category, clamped to [-AFFINITY_LIMIT, AFFINITY_LIMIT].
export function categoryAffinity(signals: Pick<UserSignals, 'reactions'>): Map<string, number> {
  const sums = new Map<string, number>()
  for (const { category, reaction } of signals.reactions) {
    sums.set(category, (sums.get(category) ?? 0) + REACTION_WEIGHTS[reaction])
  }
  const clamped = new Map<string, number>()
  for (const [category, sum] of sums) {
    clamped.set(category, Math.min(AFFINITY_LIMIT, Math.max(-AFFINITY_LIMIT, sum)))
  }
  return clamped
}

// Upcoming events only, most popular first. Ties go to the earlier start, then to the smaller id.
export function rankGeneral<T extends RankableEvent>(events: readonly T[], now: Date): T[] {
  return events.filter((event) => isUpcoming(event, now)).sort(byScoreThenStart(popularity))
}

// Upcoming events minus those the user marked not_for_me, ordered by the personal score.
// A user with no interests and no reactions gets the same order as rankGeneral.
export function rankForUser<T extends RankableEvent>(events: readonly T[], signals: UserSignals, now: Date): T[] {
  const notForMe = new Set(
    signals.reactions.filter((signal) => signal.reaction === 'not_for_me').map((signal) => signal.eventId),
  )
  const interests = new Set(signals.interests)
  const affinity = categoryAffinity(signals)
  return events
    .filter((event) => isUpcoming(event, now) && !notForMe.has(event.id))
    .sort(byScoreThenStart((event: T) => personalScore(event, interests, affinity)))
}

function isUpcoming(event: RankableEvent, now: Date): boolean {
  return event.startsAt.getTime() >= now.getTime()
}

function byScoreThenStart<T extends RankableEvent>(score: (event: T) => number) {
  return (a: T, b: T) =>
    score(b) - score(a) || a.startsAt.getTime() - b.startsAt.getTime() || compareText(a.id, b.id)
}

function compareText(a: string, b: string): number {
  if (a < b) return -1
  if (a > b) return 1
  return 0
}
