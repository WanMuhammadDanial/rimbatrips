/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

const watch = (page: Page) => { const problems: string[] = []; page.on('pageerror', (e) => problems.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/40[19]|status of/.test(m.text())) problems.push(m.text()); }); return problems; };
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

test('a visitor books a trip and cancels it', async ({ page }, info) => {
  const problems = watch(page), who = info.project.name === 'phone' ? 'aisha' : 'ben';
  await page.goto('/'); await noSideScroll(page);
  await page.getByRole('link', { name: /Kundasang farm day/ }).click();
  await page.getByRole('button', { name: 'Log in to book' }).click();
  await page.getByLabel('Name').fill(who);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Kundasang farm day' })).toBeVisible();   // back where we were
  await expect(page.getByRole('button', { name: 'Book', exact: true })).toBeDisabled();
  await page.getByRole('radio').first().check();
  await page.getByLabel('Seats').selectOption('2'); await expect(page.getByText('RM 360')).toBeVisible(); await noSideScroll(page);
  await page.getByRole('button', { name: 'Book', exact: true }).dblclick();                 // impatient on purpose
  await expect(page.getByRole('heading', { name: 'You are going' })).toBeVisible();
  await page.getByRole('link', { name: 'See my trips' }).click();
  await expect(page.getByRole('listitem')).toHaveCount(1); await noSideScroll(page);
  await page.getByRole('button', { name: 'Cancel trip' }).click();
  await page.getByRole('button', { name: 'Yes, cancel' }).click();
  await expect(page.getByText('Cancelled')).toBeVisible();
  await page.reload(); await expect(page.getByText('Cancelled')).toBeVisible();             // a deep link survives a refresh
  expect(problems).toEqual([]);
});

test('a page that needs a login sends you there and back', async ({ page }) => {
  await page.goto('/my-trips');
  await page.getByLabel('Name').fill('newcomer'); await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('You have no trips yet.')).toBeVisible();
  await page.goto('/no/such/page'); await expect(page.getByRole('heading', { name: 'This path ends here' })).toBeVisible();
});

test('the real login flow uses PKCE and sends the access token', async ({ page, baseURL }) => {
  const idp = 'https://cognito-idp.us-east-1.amazonaws.com/us-east-1_TEST', domain = 'https://rimba-test.auth.us-east-1.amazoncognito.com';
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url'), now = Math.floor(Date.now() / 1000);
  let challenge: string | null = null, sent: string | undefined, verifier: string | null = null;
  await page.route('**/config.json', (r) => r.fulfill({ json: { stage: 'dev', api: '/api', login: { authority: idp, clientId: 'web1', domain } } }));
  await page.route('**/*', async (r) => {   // this test's pretend Cognito needs a wider content rule than the local server allows
    const url = r.request().url();
    if (url.endsWith('/config.json')) return r.fallback();
    if (url.startsWith(idp)) return r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { issuer: idp, authorization_endpoint: domain + '/oauth2/authorize', token_endpoint: domain + '/oauth2/token', userinfo_endpoint: domain + '/oauth2/userInfo', jwks_uri: idp + '/jwks' } });
    if (url.startsWith(domain + '/oauth2/authorize')) {
      const q = new URL(url).searchParams; challenge = q.get('code_challenge'); expect(q.get('code_challenge_method')).toBe('S256'); expect(q.get('redirect_uri')).toBe(baseURL + '/login/done');
      return r.fulfill({ contentType: 'text/html', body: `<script>location.replace('${baseURL}/login/done?code=c1&state=${q.get('state')}')</script>` });
    }
    if (url === domain + '/oauth2/token') { verifier = new URLSearchParams(r.request().postData()!).get('code_verifier');
      return r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { token_type: 'Bearer', expires_in: 3600, access_token: 'ACCESS', refresh_token: 'R', id_token: `${b64({ alg: 'none' })}.${b64({ iss: idp, aud: 'web1', sub: 's1', email: 'aisha@example.com', iat: now, exp: now + 3600 })}.x` } }); }
    if (url.endsWith('/api/my/bookings')) { sent = r.request().headers().authorization; return r.fulfill({ json: [] }); }
    if (r.request().isNavigationRequest()) { const res = await r.fetch(); const h = res.headers(); delete h['content-security-policy']; return r.fulfill({ response: res, headers: h }); }
    return r.fallback();
  });
  await page.goto('/my-trips');
  await expect(page.getByText('You have no trips yet.')).toBeVisible();
  expect(sent).toBe('Bearer ACCESS');
  const { createHash } = await import('node:crypto');
  expect(createHash('sha256').update(verifier!).digest('base64url')).toBe(challenge);
  expect(new URL(page.url()).pathname).toBe('/my-trips');
});
