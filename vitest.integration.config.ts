import { existsSync } from 'node:fs'
import path from 'node:path'
import { defineConfig } from 'vitest/config'

// Integration tests need a live database. Load .env when present (Node does not
// override variables that are already set), then fail fast if DATABASE_URL is missing.
const envFile = path.resolve(import.meta.dirname, '.env')
if (existsSync(envFile)) {
  process.loadEnvFile(envFile)
}
if (!process.env.DATABASE_URL) {
  throw new Error(
    'DATABASE_URL is not set. Integration tests need the docker Postgres: copy .env.example to .env and run `docker compose up -d db`.',
  )
}

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
    },
  },
  test: {
    include: ['tests/integration/**/*.test.ts'],
    fileParallelism: false,
  },
})

