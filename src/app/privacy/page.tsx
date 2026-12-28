import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = { title: 'Privacy notice' }

export default function PrivacyPage() {
  return (
    <main>
      <h1>Privacy notice</h1>
      <p>
        This notice describes what this EventLog site stores about you and what it does with that information.
        The cookies it sets are listed in the <Link href="/cookies">cookie notice</Link>.
      </p>

      <h2>What we store when you create an account</h2>
      <ul>
        <li>Your email address and display name.</li>
        <li>A password hash. Your password is stored only as a scrypt hash, never in plain text.</li>
        <li>Your sessions. The session token is stored only as a SHA-256 hash, and the browser holds the token itself.</li>
        <li>The interests and home place you choose in your settings.</li>
      </ul>

      <h2>What you add</h2>
      <ul>
        <li>Events you log, with the details you type in.</li>
        <li>Your reactions to events: going, interested, or not for me.</li>
        <li>Reports you file about events.</li>
      </ul>

      <h2>IP addresses</h2>
      <p>
        The site uses your IP address only in memory, to limit how often signup, login, and reaction requests can
        be made. IP addresses are not written to the database. Your hosting provider or a reverse proxy may keep
        access logs that include IP addresses. Those logs are outside this application.
      </p>

      <h2>Your location</h2>
      <p>
        &quot;Use my location&quot; reads your browser position only after you click the button. The coordinates stay in
        your browser. The only thing added to the page address is the name of the place you pick.
      </p>

      <h2>Third parties</h2>
      <p>
        Event listings come from public sources: the King County open-data portals, the Seattle open-data portal if the operator enables it, and any
        calendar feeds the operator configures. Those requests carry no personal information about you.
      </p>
      <p>
        When event summaries are enabled, the site sends each event&apos;s title, start time, venue, address, and
        category to Anthropic to write the summary. It sends no personal information.
      </p>

      <h2>Analytics and advertising</h2>
      <p>
        Analytics are not included in this release, and no advertising is shown. If analytics are added later,
        this notice will be updated before they start.
      </p>

      <h2>Who can see your data</h2>
      <p>
        Site administrators can see reported events and can hide, restore, or remove them. Events you log and
        reactions are shown only as counts or as published events.
      </p>

      <h2>How long data is kept</h2>
      <p>
        A session lasts 30 days. This release has no self-service account deletion and no automatic deletion of
        content. To ask for your account to be deleted, contact the operator of this site.
      </p>

      <h2>Your choices</h2>
      <p>
        You can browse events without an account. Logging out ends your session and deletes the session cookie.
      </p>
    </main>
  )
}
