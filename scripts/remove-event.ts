import { getSql } from '@/db/client'
const SLUG_PATTERN = /^[a-z0-9-]{1,200}$/
// Marks one event removed from the command line. It does not purge the cache: the next
// revalidation window removes the event, or run the cache purge (see README).
async function main(): Promise<number> {
  const slug = process.argv[2] ?? ''
  if (!SLUG_PATTERN.test(slug)) {
    console.error('Usage: npm run event:remove -- <slug>')
    return 1
  }
  const sql = getSql()
  try {
    const rows = await sql<{ id: string }[]>`
      UPDATE events SET status = 'removed', updated_at = now() WHERE slug = ${slug} RETURNING id
    `
    if (rows.length === 0) {
      console.error(`No event has the slug "${slug}".`)
      return 1
    }
    console.log(rows[0].id)
    return 0
  } finally {
    await sql.end()
  }
}
main().then(
  (code) => {
    process.exitCode = code
  },
  (error: unknown) => {
    console.error(error)
    process.exitCode = 1
  },
)
