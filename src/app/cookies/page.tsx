import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = { title: 'Cookie notice' }

export default function CookiesPage() {
  return (
    <main>
      <h1>Cookie notice</h1>
      <p>
        This site sets one cookie. It is needed to keep you logged in, so it does not need consent.
        The privacy details are in the <Link href="/privacy">privacy notice</Link>.
      </p>
      <h2>The cookie this site sets</h2>
      <div className="table-scroll" role="region" aria-label="Cookie details" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Purpose</th>
              <th scope="col">Lifetime</th>
              <th scope="col">Attributes</th>
              <th scope="col">Set and removed</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>eventlog_session</td>
              <td>Keeps you logged in. Strictly necessary.</td>
              <td>30 days</td>
              <td>HttpOnly, SameSite=Lax, Secure on HTTPS, Path=/</td>
              <td>Set at signup and login. Deleted at logout.</td>
            </tr>
          </tbody>
        </table>
      </div>
      <h2>Other cookies</h2>
      <p>The site sets no other cookies.</p>
      <h2>Analytics</h2>
      <p>
        Analytics are not included, so no analytics cookies are set. A future analytics addition must update this
        page first.
      </p>
      <h2>Consent</h2>
      <p>
        The session cookie is strictly necessary for the login feature, so the site shows no cookie banner.
      </p>
    </main>
  )
}
