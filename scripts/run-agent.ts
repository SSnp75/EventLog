import { runAgentCycle } from '@/agent/run'
import { summarizeWithAnthropic } from '@/agent/summarize'
import { getSql } from '@/db/client'
import { getAgentConfig } from '@/lib/config'
// Runs one ingest cycle and exits. Exit code 1 means the cycle threw. A partial run exits 0 and is
// recorded in agent_runs.
async function main(): Promise<void> {
  const config = getAgentConfig()
  const llm = config.ANTHROPIC_API_KEY
    ? (event: Parameters<typeof summarizeWithAnthropic>[0]['event']) =>
        summarizeWithAnthropic({
          apiKey: config.ANTHROPIC_API_KEY,
          model: config.SUMMARY_MODEL,
          event,
          fetchImpl: fetch,
        })
    : null
  try {
    const result = await runAgentCycle({ config, fetchImpl: fetch, now: new Date(), llm })
    console.log(
      `Agent run ${result.status}: ${result.eventsUpserted} events upserted, ${result.summariesWritten} summaries written.`,
    )
  } finally {
    await getSql().end()
  }
}
main().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
