import { describe, expect, it } from 'vitest'
import { parseAgentConfig, parseConfig, parseDatabaseConfig } from '@/lib/config'

const validEnv: Record<string, string | undefined> = {
  DATABASE_URL: 'postgres://eventlog:eventlog@localhost:5432/eventlog',
  APP_BASE_URL: 'http://localhost:3000/',
  EVENTLOG_LOCALITY_NAME: 'San Francisco, CA',
  EVENTLOG_LOCALITY_TIMEZONE: 'America/Los_Angeles',
  EVENTLOG_LOCALITY_LAT: '37.7749',
  EVENTLOG_LOCALITY_LNG: '-122.4194',
  EVENTLOG_RADIUS_KM: '40',
}

describe('parseConfig', () => {
  it('parses a valid env and applies defaults', () => {
    const config = parseConfig(validEnv)

    expect(config.DATABASE_URL).toBe(validEnv.DATABASE_URL)
    expect(config.APP_BASE_URL).toBe('http://localhost:3000')
    expect(config.EVENTLOG_LOCALITY_LAT).toBe(37.7749)
    expect(config.EVENTLOG_LOCALITY_LNG).toBe(-122.4194)
    expect(config.EVENTLOG_RADIUS_KM).toBe(40)
    expect(config.ADMIN_EMAILS).toEqual([])
    expect(config.REPORT_AUTO_HIDE_THRESHOLD).toBe(3)
    expect(config.AGENT_LOOKAHEAD_DAYS).toBe(60)
    expect(config.AGENT_MAX_SUMMARIES_PER_RUN).toBe(50)
    expect(config.REVALIDATE_SECRET).toBe('')
    expect(config.ICS_SOURCE_URLS).toEqual([])
    expect(config.ANTHROPIC_API_KEY).toBe('')
  })

  it('throws an error naming DATABASE_URL when it is missing', () => {
    expect(() => parseConfig({ ...validEnv, DATABASE_URL: undefined })).toThrow(
      /DATABASE_URL: is required/,
    )
  })

  it('lists every invalid or missing variable in one error', () => {
    let message = ''
    try {
      parseConfig({ EVENTLOG_LOCALITY_LAT: '999', REPORT_AUTO_HIDE_THRESHOLD: '0' })
    } catch (error) {
      message = error instanceof Error ? error.message : String(error)
    }

    expect(message).toContain('DATABASE_URL')
    expect(message).toContain('APP_BASE_URL')
    expect(message).toContain('EVENTLOG_LOCALITY_LAT')
    expect(message).toContain('REPORT_AUTO_HIDE_THRESHOLD')
  })

  it('treats empty strings as unset', () => {
    const config = parseConfig({ ...validEnv, ADMIN_EMAILS: '', REPORT_AUTO_HIDE_THRESHOLD: '' })

    expect(config.REPORT_AUTO_HIDE_THRESHOLD).toBe(3)
    expect(config.ADMIN_EMAILS).toEqual([])
  })

  it('lowercases ADMIN_EMAILS and splits ICS_SOURCE_URLS', () => {
    const config = parseConfig({
      ...validEnv,
      ADMIN_EMAILS: 'Owner@Example.com, second@example.com',
      ICS_SOURCE_URLS: 'https://example.com/a.ics, https://example.com/b.ics',
    })

    expect(config.ADMIN_EMAILS).toEqual(['owner@example.com', 'second@example.com'])
    expect(config.ICS_SOURCE_URLS).toEqual(['https://example.com/a.ics', 'https://example.com/b.ics'])
  })

  it('accepts ANTHROPIC_API_KEY without SUMMARY_MODEL, so the web build does not need agent config', () => {
    expect(parseConfig({ ...validEnv, ANTHROPIC_API_KEY: 'sk-test' }).ANTHROPIC_API_KEY).toBe('sk-test')
  })
  it('requires SUMMARY_MODEL for agent commands when ANTHROPIC_API_KEY is set', () => {
    expect(() => parseAgentConfig({ ...validEnv, ANTHROPIC_API_KEY: 'sk-test' })).toThrow(
      /SUMMARY_MODEL: is required when ANTHROPIC_API_KEY is set/,
    )
    expect(parseAgentConfig({ ...validEnv, ANTHROPIC_API_KEY: 'sk-test', SUMMARY_MODEL: 'm' }).SUMMARY_MODEL).toBe('m')
  })

  it('parses only DATABASE_URL for DB-only commands, even with an agent key and no SUMMARY_MODEL', () => {
    expect(parseDatabaseConfig({ DATABASE_URL: validEnv.DATABASE_URL, ANTHROPIC_API_KEY: 'sk-test' })).toEqual({
      DATABASE_URL: validEnv.DATABASE_URL,
    })
  })

  it('accepts up to five iCal feed URLs', () => {
    const urls = Array.from({ length: 5 }, (_, i) => `https://example.com/${i}.ics`).join(',')
    expect(parseConfig({ ...validEnv, ICS_SOURCE_URLS: urls }).ICS_SOURCE_URLS).toHaveLength(5)
  })
  it('rejects six iCal feed URLs and names ICS_SOURCE_URLS', () => {
    const urls = Array.from({ length: 6 }, (_, i) => `https://example.com/${i}.ics`).join(',')
    expect(() => parseConfig({ ...validEnv, ICS_SOURCE_URLS: urls })).toThrow(
      /ICS_SOURCE_URLS: must list at most 5 feeds/,
    )
  })
  it('enables the Socrata datasets by default and lets SOCRATA_SOURCES_ENABLED turn them off', () => {
    expect(parseConfig(validEnv).SOCRATA_SOURCES_ENABLED).toBe(true)
    expect(parseConfig({ ...validEnv, SOCRATA_SOURCES_ENABLED: 'false' }).SOCRATA_SOURCES_ENABLED).toBe(false)
    expect(() => parseConfig({ ...validEnv, SOCRATA_SOURCES_ENABLED: 'yes' })).toThrow(/SOCRATA_SOURCES_ENABLED/)
  })
  it('leaves the Seattle permit dataset off unless SOCRATA_SEATTLE_SOURCE_ENABLED is true', () => {
    expect(parseConfig(validEnv).SOCRATA_SEATTLE_SOURCE_ENABLED).toBe(false)
    expect(parseConfig({ ...validEnv, SOCRATA_SEATTLE_SOURCE_ENABLED: 'true' }).SOCRATA_SEATTLE_SOURCE_ENABLED).toBe(true)
    expect(() => parseConfig({ ...validEnv, SOCRATA_SEATTLE_SOURCE_ENABLED: 'yes' })).toThrow(
      /SOCRATA_SEATTLE_SOURCE_ENABLED/,
    )
  })
  it('rejects an unknown time zone', () => {
    expect(() =>
      parseConfig({ ...validEnv, EVENTLOG_LOCALITY_TIMEZONE: 'Mars/Olympus' }),
    ).toThrow(/EVENTLOG_LOCALITY_TIMEZONE: must be a valid IANA time zone/)
  })
  it('defaults the locality country code to US and the default place to san-francisco-ca', () => {
    const config = parseConfig(validEnv)
    expect(config.EVENTLOG_LOCALITY_COUNTRY_CODE).toBe('US')
    expect(config.EVENTLOG_DEFAULT_PLACE).toBe('san-francisco-ca')
  })
  it('rejects a locality country code that is not two uppercase letters', () => {
    expect(() => parseConfig({ ...validEnv, EVENTLOG_LOCALITY_COUNTRY_CODE: 'usa' })).toThrow(
      /EVENTLOG_LOCALITY_COUNTRY_CODE: must be a two-letter country code/,
    )
  })
})
