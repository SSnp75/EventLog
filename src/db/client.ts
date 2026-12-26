import postgres from 'postgres'
import { getDatabaseConfig } from '@/lib/config'

let sql: postgres.Sql | undefined

// Lazily creates one pooled client per process. Nothing connects until the first query.
export function getSql(): postgres.Sql {
  if (!sql) {
    sql = postgres(getDatabaseConfig().DATABASE_URL, { max: 10 })
  }
  return sql
}
