# Handoff 3: Angular site

**State:** finished. 45 tests, 3 site unit tests and 6 browser tests (phone and desktop) pass.

**Try it:** `npm install && npm run build:web && npm run local`, then open http://localhost:3000. Needs Python with `pip install 'moto[server]'`. Data disappears when you stop it.
For live reload: keep `npm run local` running and start `npx ng serve` in `web/` (port 4200, forwards `/api`).

**Built**
- `web/src/app`: `config.ts` (reads `/config.json`), `auth.ts` (Cognito login with PKCE, or a pretend login on a laptop), `api.ts` (retries only when safe), `pages.ts`.
- `tools/local-server.ts`: runs the real function code behind a pretend API Gateway, with the same content security rule as CloudFront.
- `tools/e2e`: browser tests. First time: `npx playwright install chromium`, then `npm run test:e2e`.

**Tested with a stand-in:** the login flow ran against a pretend Cognito. The real login page and logout have not been seen yet.

**Know before you change things**
- `inlineCritical` is off in `angular.json`. Turning it on adds an inline script handler that the security rule blocks, and the site loses its styles.
- Old files stay in the bucket after a deploy (`prune: false`), so open tabs keep working.

**Next:** milestone 4, a .NET service in `legacy/quotes` and an opt-in `Rimba-classic` stack (paid while it runs).
