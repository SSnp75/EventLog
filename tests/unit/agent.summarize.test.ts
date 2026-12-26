import { describe, expect, it, vi } from 'vitest'
import { buildSummaryPrompt, summarizeWithAnthropic, summaryHash, type SummaryInput } from '@/agent/summarize'
const event: SummaryInput = {
  title: 'Jazz Night at the Park',
  startsAt: new Date('2030-06-14T02:30:00.000Z'),
  venueName: 'Golden Gate Park Bandshell',
  address: 'Music Concourse Dr',
  category: 'music',
}
function messageResponse(text: string | null, status = 200): Response {
  const content = text === null ? [] : [{ type: 'text', text }]
  return new Response(JSON.stringify({ id: 'msg_1', type: 'message', content }), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}
describe('summaryHash', () => {
  it('is stable for the same fields and changes when the title changes', () => {
    expect(summaryHash(event)).toBe(summaryHash({ ...event }))
    expect(summaryHash({ ...event, title: 'Jazz Night at the Park (Late Set)' })).not.toBe(summaryHash(event))
  })
  it('changes when the start, venue, or category changes', () => {
    const base = summaryHash(event)
    expect(summaryHash({ ...event, startsAt: new Date('2030-06-15T02:30:00.000Z') })).not.toBe(base)
    expect(summaryHash({ ...event, venueName: null })).not.toBe(base)
    expect(summaryHash({ ...event, category: 'arts' })).not.toBe(base)
  })
})
describe('buildSummaryPrompt', () => {
  it('states the limits and includes only the supplied facts', () => {
    const prompt = buildSummaryPrompt(event)
    expect(prompt).toContain('2 to 3 sentences')
    expect(prompt).toContain('600 characters')
    expect(prompt).toContain('Title: Jazz Night at the Park')
    expect(prompt).toContain('Venue: Golden Gate Park Bandshell')
  })
})
describe('summarizeWithAnthropic', () => {
  it('posts the Messages request with the required headers and body shape', async () => {
    const fetchImpl = vi.fn(async () => messageResponse('A relaxed evening of jazz under the trees.'))
    const summary = await summarizeWithAnthropic({
      apiKey: 'sk-test',
      model: 'test-model',
      event,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    expect(summary).toBe('A relaxed evening of jazz under the trees.')
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.anthropic.com/v1/messages')
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({
      'x-api-key': 'sk-test',
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    })
    const body = JSON.parse(String(init.body)) as {
      model: string
      max_tokens: number
      messages: { role: string; content: string }[]
    }
    expect(body.model).toBe('test-model')
    expect(body.max_tokens).toBe(200)
    expect(body.messages).toHaveLength(1)
    expect(body.messages[0]?.role).toBe('user')
    expect(body.messages[0]?.content).toContain('Title: Jazz Night at the Park')
  })
  it('throws on a non-2xx response and the message does not include the key', async () => {
    const fetchImpl = vi.fn(async () => messageResponse(null, 401))
    const failure = summarizeWithAnthropic({
      apiKey: 'sk-secret',
      model: 'test-model',
      event,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    const error = await failure.then(
      () => new Error('expected a failure'),
      (caught: unknown) => caught,
    )
    expect((error as Error).message).toBe('Anthropic request failed with HTTP 401')
    expect((error as Error).message).not.toContain('sk-secret')
  })
  it('throws when the reply has no text', async () => {
    const fetchImpl = vi.fn(async () => messageResponse('   '))
    await expect(
      summarizeWithAnthropic({
        apiKey: 'sk-test',
        model: 'test-model',
        event,
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    ).rejects.toThrow('Anthropic reply had no text')
  })
  it('caps the summary at 600 characters', async () => {
    const fetchImpl = vi.fn(async () => messageResponse('x'.repeat(900)))
    const summary = await summarizeWithAnthropic({
      apiKey: 'sk-test',
      model: 'test-model',
      event,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    expect(summary).toHaveLength(600)
  })
})
