import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import ErrorPage from '@/app/error'
import GlobalErrorPage from '@/app/global-error'
import NotFound from '@/app/not-found'

const SECRET = 'internal-detail-7f3a'

describe('error pages', () => {
  it('shows a generic message with a retry button and never the error text', () => {
    const html = renderToStaticMarkup(
      createElement(ErrorPage, { error: new Error(SECRET), retry: () => {} }),
    )
    expect(html).toContain('Try again')
    expect(html).toContain('Something went wrong')
    expect(html).not.toContain(SECRET)
  })

  it('shows the digest reference when Next sets one, and nothing else from the error', () => {
    const error = Object.assign(new Error(SECRET), { digest: '1234567890' })
    const html = renderToStaticMarkup(createElement(ErrorPage, { error, retry: () => {} }))
    expect(html).toContain('Reference: 1234567890')
    expect(html).not.toContain(SECRET)
  })

  it('renders the not-found page', () => {
    const html = renderToStaticMarkup(createElement(NotFound))
    expect(html).toContain('Page not found')
    expect(html).not.toContain('Error:')
  })

  it('renders the global error page with its own document and without the error text', () => {
    const html = renderToStaticMarkup(
      createElement(GlobalErrorPage, { error: new Error(SECRET), retry: () => {} }),
    )
    expect(html).toContain('<html')
    expect(html).toContain('<body')
    expect(html).toContain('Try again')
    expect(html).not.toContain(SECRET)
  })
})
