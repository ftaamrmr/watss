import { afterEach, expect, it, vi } from 'vitest';
import { POST } from './route';

const drain = vi.hoisted(() => vi.fn());
vi.mock('@/lib/billing/admin-client', () => ({ billingAdmin: () => ({}) }));
vi.mock('@/lib/webhooks/deliver', () => ({ drainWebhookJobs: drain }));

function request(secret: string) {
  return new Request('https://example.test/api/cron/webhooks', {
    method: 'POST',
    headers: { 'x-cron-secret': secret },
  });
}

afterEach(() => vi.unstubAllEnvs());

it('fails closed when unconfigured or unauthorized', async () => {
  vi.stubEnv('WEBHOOK_CRON_SECRET', '');
  expect((await POST(request(''))).status).toBe(503);
  vi.stubEnv('WEBHOOK_CRON_SECRET', 'test-only');
  expect((await POST(request(''))).status).toBe(401);
  expect((await POST(request('incorrect'))).status).toBe(401);
  expect(drain).not.toHaveBeenCalled();
});

it('returns counts only and reports worker failures without sensitive details', async () => {
  vi.stubEnv('WEBHOOK_CRON_SECRET', 'test-only');
  const counts = { attempted: 3, delivered: 2, failed: 1 };
  drain.mockResolvedValueOnce(counts).mockRejectedValueOnce(new Error('private details'));
  expect(await (await POST(request('test-only'))).json()).toEqual(counts);
  const failure = await POST(request('test-only'));
  expect(failure.status).toBe(500);
  expect(await failure.text()).not.toContain('private details');
});
