import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { getSql } from '@/db/client'

const MIGRATIONS_DIR = path.resolve(import.meta.dirname, '..', 'src', 'db', 'migrations')
// Arbitrary constant key for the advisory lock that serializes concurrent migrators.
const MIGRATION_LOCK_KEY = 'eventlog:migrations'

async function main(): Promise<void> {
  const sql = getSql()
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `

    const files = (await readdir(MIGRATIONS_DIR))
      .filter((file) => file.endsWith('.sql'))
      .sort()

    let applied = 0
    for (const file of files) {
      const didApply = await sql.begin(async (tx) => {
        // The lock is released at commit. The check runs under the lock, so two
        // concurrent runs cannot apply the same file twice.
        await tx`SELECT pg_advisory_xact_lock(hashtext(${MIGRATION_LOCK_KEY}))`

        const existing = await tx`SELECT 1 FROM schema_migrations WHERE name = ${file}`
        if (existing.length > 0) {
          return false
        }

        const text = await readFile(path.join(MIGRATIONS_DIR, file), 'utf8')
        await tx.unsafe(text)
        await tx`INSERT INTO schema_migrations (name) VALUES (${file})`
        return true
      })

      if (didApply) {
        applied += 1
        console.log(`applied ${file}`)
      }
    }

    console.log(
      applied === 0
        ? 'No pending migrations.'
        : `Applied ${applied} migration${applied === 1 ? '' : 's'}.`,
    )
  } finally {
    await sql.end()
  }
}

main().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})

