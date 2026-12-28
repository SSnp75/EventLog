import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import CookiesPage from '@/app/cookies/page'
import PrivacyPage from '@/app/privacy/page'

const privacy = renderToStaticMarkup(createElement(PrivacyPage))
const cookies = renderToStaticMarkup(createElement(CookiesPage))

describe('privacy notice', () => {
  it('has its heading', () => {
    expect(privacy).toMatch(/<h1[^>]*>Privacy notice<\/h1>/)
  })

  it('says analytics are not included', () => {
    expect(privacy).toContain('Analytics are not included')
  })
})

describe('cookie notice', () => {
  it('has its heading', () => {
    expect(cookies).toMatch(/<h1[^>]*>Cookie notice<\/h1>/)
  })

  it('names the one cookie the app sets', () => {
    expect(cookies).toContain('eventlog_session')
    expect(cookies).toContain('The site sets no other cookies.')
  })

  it('says analytics are not included', () => {
    expect(cookies).toContain('Analytics are not included')
  })
})
