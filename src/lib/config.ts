import { z } from 'zod'

// Empty strings count as unset, so `KEY=` in .env behaves like a missing key.
const numberInRange = (min: number, max: number) =>
  z
    .string()
    .regex(/^-?\d+(\.\d+)?$/, 'must be a number')
    .transform(Number)
    .pipe(z.number().min(min).max(max))

const wholeNumber = (min: number) =>
  z
    .string()
    .regex(/^\d+$/, 'must be a whole number')
    .transform(Number)
    .pipe(z.number().int().min(min))

const commaList = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0),
  )

const isValidTimeZone = (zone: string): boolean => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone })
    return true
  } catch {
    return false
  }
}

const databaseUrl = z.url({ protocol: /^postgres(ql)?$/ })
// DB-only commands (migrations, integration tests) need only DATABASE_URL, so agent keys
// that are set without their companions cannot block them.
const databaseSchema = z.object({ DATABASE_URL: databaseUrl })
const envSchema = z
  .object({
    DATABASE_URL: databaseUrl,
    APP_BASE_URL: z
      .url({ protocol: /^https?$/ })
      .transform((value) => value.replace(/\/+$/, '')),
    EVENTLOG_LOCALITY_NAME: z.string().trim().min(1),
    EVENTLOG_LOCALITY_TIMEZONE: z
      .string()
      .trim()
      .refine(isValidTimeZone, 'must be a valid IANA time zone'),
    EVENTLOG_LOCALITY_LAT: numberInRange(-90, 90),
    EVENTLOG_LOCALITY_LNG: numberInRange(-180, 180),
    EVENTLOG_RADIUS_KM: numberInRange(0.1, 1000),
    EVENTLOG_LOCALITY_COUNTRY_CODE: z
      .string()
      .trim()
      .regex(/^[A-Z]{2}$/, 'must be a two-letter country code')
      .default('US'),
    EVENTLOG_DEFAULT_PLACE: z.string().trim().min(1).default('san-francisco-ca'),

    ADMIN_EMAILS: commaList
      .transform((items) => items.map((item) => item.toLowerCase()))
      .pipe(z.array(z.email())),
    REPORT_AUTO_HIDE_THRESHOLD: wholeNumber(1).default(3),
    AGENT_LOOKAHEAD_DAYS: wholeNumber(1).default(60),
    AGENT_MAX_SUMMARIES_PER_RUN: wholeNumber(0).default(50),
    REVALIDATE_SECRET: z.string().default(''),

    TICKETMASTER_API_KEY: z.string().default(''),
    ICS_SOURCE_URLS: commaList.pipe(
      z.array(z.url({ protocol: /^https?$/ })).max(5, 'must list at most 5 feeds'),
    ),
    // The three built-in open-data datasets (see src/agent/sources/socrata.ts). Set to false to skip them.
    SOCRATA_SOURCES_ENABLED: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),
    // Off unless true. The Seattle permit dataset (dm95-f8w5) has no confirmed portal terms yet.
    SOCRATA_SEATTLE_SOURCE_ENABLED: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    SOCRATA_KING_COUNTY_APP_TOKEN: z.string().default(''),
    SOCRATA_SEATTLE_APP_TOKEN: z.string().default(''),
    ANTHROPIC_API_KEY: z.string().default(''),
    SUMMARY_MODEL: z.string().default(''),
  })

// Agent commands need a summary model whenever a summary key is set. The web app never
// calls the LLM, so this check stays out of envSchema. Otherwise `next build` fails
// whenever the machine has ANTHROPIC_API_KEY but no SUMMARY_MODEL.
const agentSchema = envSchema.superRefine((value, ctx) => {
  if (value.ANTHROPIC_API_KEY && !value.SUMMARY_MODEL) {
    ctx.addIssue({
      code: 'custom',
      path: ['SUMMARY_MODEL'],
      message: 'is required when ANTHROPIC_API_KEY is set',
    })
  }
})

export type Config = z.infer<typeof envSchema>
export type DatabaseConfig = z.infer<typeof databaseSchema>

// Validates an env-like object. Throws one error that names every invalid or missing key.
export function parseConfig(source: Record<string, string | undefined>): Config {
  return parseWith(envSchema, source)
}

// Same as parseConfig, plus the agent-only rules. Used by agent commands.
export function parseAgentConfig(source: Record<string, string | undefined>): Config {
  return parseWith(agentSchema, source)
}

export function parseDatabaseConfig(source: Record<string, string | undefined>): DatabaseConfig {
  return parseWith(databaseSchema, source)
}

function parseWith<T>(schema: z.ZodType<T>, source: Record<string, string | undefined>): T {
  const input: Record<string, string | undefined> = {}
  for (const [key, value] of Object.entries(source)) {
    input[key] = value === '' ? undefined : value
  }

  const result = schema.safeParse(input)
  if (result.success) {
    return result.data
  }

  const problems = result.error.issues.map((issue) => {
    const key = issue.path.map(String).join('.') || '(root)'
    const missing = input[key] === undefined && issue.code === 'invalid_type'
    return `  - ${key}: ${missing ? 'is required' : issue.message}`
  })
  throw new Error(
    `Invalid environment configuration (${problems.length} problem${problems.length === 1 ? '' : 's'}):\n${problems.join('\n')}`,
  )
}

let cached: Config | undefined

export function getConfig(): Config {
  if (!cached) {
    cached = parseConfig(process.env)
  }
  return cached
}

let cachedAgent: Config | undefined
export function getAgentConfig(): Config {
  if (!cachedAgent) {
    cachedAgent = parseAgentConfig(process.env)
  }
  return cachedAgent
}

let cachedDatabase: DatabaseConfig | undefined

export function getDatabaseConfig(): DatabaseConfig {
  if (!cachedDatabase) {
    cachedDatabase = parseDatabaseConfig(process.env)
  }
  return cachedDatabase
}
