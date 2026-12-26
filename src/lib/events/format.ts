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

export function formatEventRange(startsAt: string, endsAt: string | null, timeZone: string): string {
  const start = formatEventDateTime(startsAt, timeZone)
  return endsAt ? `${start} to ${formatEventDateTime(endsAt, timeZone)}` : start
}
