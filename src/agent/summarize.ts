import { createHash } from 'node:crypto'
import { z } from 'zod'
export type SummaryInput = {
  title: string
  startsAt: Date
  venueName: string | null
  address: string | null
  category: string
}
// Given one event, returns the summary text. Used by the run cycle, which stores only what this returns.
export type SummaryClient = (event: SummaryInput) => Promise<string>
const ANTHROPIC_MESSAGES_URL = 'https://api.anthropic.com/v1/messages'
const ANTHROPIC_VERSION = '2023-06-01'
const MAX_TOKENS = 200
const MAX_SUMMARY_LENGTH = 600
const REQUEST_TIMEOUT_MS = 30_000
const responseSchema = z.object({
  content: z.array(z.object({ type: z.string(), text: z.string().optional() })),
})
// Changes when a field that the summary is written from changes. The hash decides whether a new LLM call is needed.
export function summaryHash(
  event: Pick<SummaryInput, 'title' | 'startsAt' | 'venueName' | 'category'>,
): string {
  const input = `${event.title}|${event.startsAt.toISOString()}|${event.venueName ?? ''}|${event.category}`
  return createHash('sha256').update(input, 'utf8').digest('hex')
}
export function buildSummaryPrompt(event: SummaryInput): string {
  return [
    'Write a short, encouraging summary of this local event for someone deciding whether to go.',
    'Use 2 to 3 sentences of plain text, at most 600 characters.',
    'Use only the facts below. Do not invent details, prices, or attendance numbers, and do not say how many people are going.',
    '',
    `Title: ${event.title}`,
    `Starts: ${event.startsAt.toISOString()}`,
    `Venue: ${event.venueName ?? 'not given'}`,
    `Address: ${event.address ?? 'not given'}`,
    `Category: ${event.category}`,
  ].join('\n')
}
// Throws on a non-2xx response or an empty reply. The error names only the status, never the key.
export async function summarizeWithAnthropic(options: {
  apiKey: string
  model: string
  event: SummaryInput
  fetchImpl: typeof fetch
}): Promise<string> {
  const { apiKey, model, event, fetchImpl } = options
  const response = await fetchImpl(ANTHROPIC_MESSAGES_URL, {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': ANTHROPIC_VERSION,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model,
      max_tokens: MAX_TOKENS,
      messages: [{ role: 'user', content: buildSummaryPrompt(event) }],
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (!response.ok) {
    throw new Error(`Anthropic request failed with HTTP ${response.status}`)
  }
  const body = responseSchema.parse(await response.json())
  const block = body.content.find((item) => item.type === 'text')
  const text = (block?.text ?? '').trim()
  if (!text) {
    throw new Error('Anthropic reply had no text')
  }
  return text.slice(0, MAX_SUMMARY_LENGTH)
}
