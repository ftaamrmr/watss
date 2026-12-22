import { expect, test, type Page } from '@playwright/test';

async function capture(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    )
  ).toBeLessThanOrEqual(1);
  await page.screenshot({
    path: test.info().outputPath(name + '.png'),
    fullPage: true,
    animations: 'disabled',
  });
}

test('Arabic home, FAQ and pilot overview', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'كل محادثات متجرك'
  );
  await expect(
    page.getByRole('link', { name: 'أنشئ حساب متجرك' })
  ).toHaveAttribute('href', '/signup');
  await capture(page, 'home-ar');
  await page.getByRole('link', { name: 'تفاصيل الربط' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'ربط سلة التجريبي'
  );
  await capture(page, 'salla-ar');
  await page.getByRole('link', { name: 'تواصل مع الدعم' }).click();
  await expect(page.locator('#contact')).toBeVisible();
  await page.locator('summary').first().click();
  await expect(page.locator('details[open]')).toHaveCount(1);
  await capture(page, 'help-ar');
});

test('English locale cookie selects LTR across public pages', async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([{ name: 'locale', value: 'en', url: baseURL! }]);
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'One inbox'
  );
  await capture(page, 'home-en');
  await page.getByRole('link', { name: 'Refunds' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Cancellations and refunds'
  );
  await expect(page.getByText(/Draft for legal review/)).toBeVisible();
});

test('unauthenticated dashboard redirects to sign-in without credentials', async ({
  page,
}) => {
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
  await expect(page.locator('#email')).toBeVisible();
  await expect(page.locator('#password')).toBeVisible();
  await capture(page, 'login-ar');
});

test('admin pages and tenant APIs require a session', async ({ request }) => {
  for (const path of ['/admin', '/operator-verify']) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(307);
    expect(new URL(response.headers().location, response.url()).pathname).toBe(
      '/login'
    );
  }
  for (const path of [
    '/api/admin/overview',
    '/api/admin/plans',
    '/api/integrations/salla',
  ]) {
    const response = await request.get(path);
    expect(response.status()).toBe(401);
  }
});

test('unsigned provider events are rejected before processing', async ({
  request,
}) => {
  for (const path of [
    '/api/whatsapp/webhook',
    '/api/integrations/salla/webhook',
  ]) {
    const response = await request.post(path, { data: {} });
    expect(response.status()).toBe(401);
  }
});

test('expired signup links offer sign-in while keeping the invitation', async ({
  page,
}) => {
  const token = 't'.repeat(43);
  await page.goto('/auth/confirm?error=expired&invite=' + token);
  await expect(page.locator('form').getByRole('alert')).toContainText(
    'تعذّر تأكيد البريد'
  );
  await expect(
    page.locator('a[href="/signup?invite=' + token + '"]')
  ).toBeVisible();
});
