const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');

const baseUrl = process.env.BROCORE_WEB_TEST_URL || 'http://localhost:5173';
const invitedEmail = 'invited+team@example.test';
const inviteQuery = `identifier=${encodeURIComponent(invitedEmail)}`;

(async () => {
  const browser = await chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL || 'chrome' });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(10000);
    const errors = [];
    const codeRequests = [];
    let emailOtpEnabled = true;
    let hasPassword = false;
    const passwordBodies = [];
    const token = () => ({ accessToken: 'a', tokenType: 'Bearer', expiresIn: 900, userId: 'u1', tenantId: 't1', passwordChangeRequired: !hasPassword });
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/api/v1/**', async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      switch (path) {
        case '/api/v1/auth/refresh':
          return route.fulfill({ status: 401 });
        case '/api/v1/auth/login-options':
          return route.fulfill({ json: {
            tenantCode: 'team', tenantName: 'Team', product: 'BROCORE',
            passwordLogin: true, otpLoginEmail: emailOtpEnabled, otpLoginSms: false,
          } });
        case '/api/v1/auth/otp/request':
        case '/api/v1/auth/password/reset/request':
          codeRequests.push({ path, ...request.postDataJSON() });
          return route.fulfill({ status: 204 });
        case '/api/v1/auth/otp/verify':
          return route.fulfill({ json: token() });
        case '/api/v1/reference-data':
          return route.fulfill({ json: { version: '1', lists: {} } });
        case '/api/v1/me/password':
          passwordBodies.push(request.postDataJSON());
          hasPassword = true;
          return route.fulfill({ json: token() });
        case '/api/v1/me':
          return route.fulfill({ json: {
            user: { id: 'u1', fullName: 'Invited Member', status: 'ACTIVE', mustChangePassword: false, hasPassword },
            tenantId: 't1', tenantCode: 'team', tenantName: 'Team', product: 'BROCORE',
            businessEntitySetupRequired: false, permissions: [], recapFromHour: 18,
          } });
        default:
          throw new Error(`Unexpected request: ${path}`);
      }
    });

    const identifier = page.locator('#identifier');
    const code = page.getByLabel('Code', { exact: true });
    const sendCode = page.getByRole('button', { name: 'Send code', exact: true });

    await page.goto(`${baseUrl}/login?method=otp&${inviteQuery}`);
    await sendCode.waitFor();
    assert.equal(await identifier.inputValue(), invitedEmail);
    assert.equal(await identifier.isEnabled(), true);
    assert.equal(await identifier.isEditable(), false);
    await sendCode.click();
    await code.waitFor();
    assert.deepEqual(codeRequests.at(-1), { path: '/api/v1/auth/otp/request', identifier: invitedEmail });
    await page.getByRole('button', { name: 'Back to send code', exact: true }).click();
    await code.waitFor({ state: 'hidden' });
    assert.equal(await identifier.inputValue(), invitedEmail);
    assert.equal(await identifier.isEditable(), false);

    await page.goto(`${baseUrl}/login?method=otp`);
    await sendCode.waitFor();
    assert.equal(await identifier.isEditable(), true);
    await identifier.fill('member@example.test');
    await sendCode.click();
    await code.waitFor();
    await page.getByRole('button', { name: 'Use a different email or number', exact: true }).click();
    await code.waitFor({ state: 'hidden' });
    assert.equal(await identifier.isEditable(), true);

    // Code sign-in without a password lands on "Set your password" and cannot leave until it is set.
    await page.goto(`${baseUrl}/login?method=otp&${inviteQuery}`);
    await sendCode.click();
    await code.waitFor();
    await code.fill('123456');
    await page.getByRole('button', { name: 'Verify and sign in', exact: true }).click();
    await page.getByRole('heading', { name: 'Set your password' }).waitFor();
    assert.equal(await page.getByLabel('Current password').count(), 0);
    // Client-side navigation into the app bounces back (a full reload would drop the in-memory token).
    await page.evaluate(() => { window.history.pushState({}, '', '/leads'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await page.getByRole('heading', { name: 'Set your password' }).waitFor();
    await page.getByLabel('New password', { exact: true }).fill('Secret123!');
    await page.getByLabel('Confirm new password').fill('Secret123!');
    await page.getByRole('button', { name: 'Set password', exact: true }).click();
    await page.getByRole('heading', { name: 'Set your password' }).waitFor({ state: 'hidden' });
    assert.deepEqual(passwordBodies, [{ currentPassword: '', newPassword: 'Secret123!' }]);

    emailOtpEnabled = false;
    await page.goto(`${baseUrl}/forgot-password?${inviteQuery}`);
    const sendResetCode = page.getByRole('button', { name: 'Send reset code', exact: true });
    await sendResetCode.waitFor();
    assert.equal(await identifier.inputValue(), invitedEmail);
    assert.equal(await identifier.isEnabled(), true);
    assert.equal(await identifier.isEditable(), false);
    await sendResetCode.click();
    await code.waitFor();
    assert.deepEqual(codeRequests.at(-1), { path: '/api/v1/auth/password/reset/request', identifier: invitedEmail });

    await page.goto(`${baseUrl}/forgot-password`);
    await sendResetCode.waitFor();
    assert.equal(await identifier.inputValue(), '');
    assert.equal(await identifier.isEditable(), true);
    assert.deepEqual(errors, []);
    console.log('Member invitation and ordinary authentication browser checks passed');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
