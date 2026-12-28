# Open items
Items this first release leaves out or leaves unresolved. Each one says what is missing and what to do next.
## Product gaps
1. **Password reset.** Not in this release. It needs an email provider to send the reset link.
2. **Email verification.** Not in this release. It needs an email provider. Until it exists, anyone can register
   with an address they do not own.
3. **Analytics.** Not included. The cookie notice (`/cookies`) and the privacy notice (`/privacy`) say so. Adding
   analytics means updating both pages first.
4. **Account deletion.** No self-service deletion. The privacy notice tells users to contact the operator.
5. **Owner undo.** An owner's delete is a soft delete (`status = removed`). The app offers no undo, and only a
   database change can restore the event.
## Operations
6. **Multi-server rate-limit store.** Limits are counted in memory in each Node process. Several servers multiply
   each limit by the number of processes, and a restart clears the counts. The swap steps are in
   `docs/deployment.md` ("Rate limiting and more than one server").
7. **Shared cache across servers.** `revalidateTag` clears only the process that receives it, and each process keeps
   its own cache. Several origins need a shared cache handler. The README's Scaling section describes this.
8. **Shared-IP rate limiting.** Without a reverse proxy that sets `X-Forwarded-For`, every visitor shares the
   `unknown` bucket. `docs/deployment.md` explains the proxy setup.
9. **Legal review.** The privacy and cookie notices are engineering drafts. The operator's legal review is needed
   before launch.
10. **Hosting.** Not yet chosen. Pick a host before launch, then follow `docs/deployment.md`.
## Security
11. **Nonce-based CSP.** The release allows `'unsafe-inline'` for scripts and styles, because Next.js inlines its
    runtime. Nonces need dynamic rendering on every page, which ends the cached event pages. See
    `docs/deployment.md` ("Content Security Policy").
## Data sources
12. **Seattle portal terms.** The Seattle special event permits dataset (`dm95-f8w5`) stays off by default
    (`SOCRATA_SEATTLE_SOURCE_ENABLED=false`). Its portal terms page could not be read, so no terms clause is cited.
    Read those terms before enabling the dataset.
13. **King County test-row filter.** The King County public events dataset (`ixih-h5vd`) publishes test rows. The
    code drops any row whose title exactly matches an entry in `KING_COUNTY_TEST_TITLES` in
    `src/agent/sources/socrata.ts`, before it is stored. The list holds only `Hello World` for now. Add a title only
    when it is clearly test data, and check that no real event uses it.
14. **Live API calls untested.** The Socrata datasets and the Anthropic summary API were not called live, because
    no live keys are set for this release. Their code is tested against fixtures only. Test each source with its
    real key before relying on it.
