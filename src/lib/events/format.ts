// Formats are computed on the server in the locality time zone, so every visitor sees the same local times.
export function formatCategory(category: string): string {
  const words = category.replace(/-/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export function formatEventDateTime(instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(instant))
}

// The value a datetime-local input shows for an instant, in the locality zone. Inverse of parseLocalDateTime.
export function toLocalInputValue(instant: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(instant))
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? ''
  return `${value('year')}-${value('month')}-${value('day')}T${value('hour')}:${value('minute')}`
}

export function formatEventRange(startsAt: string, endsAt: string | null, timeZone: string): string {
  const start = formatEventDateTime(startsAt, timeZone)
  return endsAt ? `${start} to ${formatEventDateTime(endsAt, timeZone)}` : start
}
