import { vi, it, expect, beforeEach } from 'vitest';
import { POST as workspace } from '@/app/api/admin/workspaces/route';
import { POST as subscription } from '@/app/api/admin/subscriptions/route';
import { PATCH as plan } from '@/app/api/admin/plans/route';
import { GET as overview } from '@/app/api/admin/overview/route';

const { guard, log, table, client } = vi.hoisted(() => {
  const table = {
    select: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    insert: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn(),
    single: vi.fn(),
  };
  return {
    guard: vi.fn(),
    log: vi.fn(),
    table,
    client: vi.fn(() => ({ from: () => table })),
  };
});
vi.mock('@/lib/admin', () => ({
  requirePlatformAdmin: guard,
  toAdminErrorResponse: (e: Error) =>
    new Response(null, { status: e.message === 'denied' ? 403 : 500 }),
}));
vi.mock('@/lib/audit', () => ({ audit: log }));
vi.mock('@/lib/billing/admin-client', () => ({ billingAdmin: client }));
const request = (fields: object) =>
  new Request('https://example.test', {
    method: 'POST',
    body: JSON.stringify({ accountId: 'workspace', ...fields }),
  });
beforeEach(() => {
  vi.clearAllMocks();
  guard.mockResolvedValue({ userId: 'admin' });
  table.maybeSingle.mockReset();
});
it('stops before privileged database access when the guard denies access', async () => {
  guard.mockRejectedValue(new Error('denied'));
  for (const handler of [workspace, subscription, plan, overview]) {
    expect((await handler(request({}))).status).toBe(403);
  }
  expect(client).not.toHaveBeenCalled();
});
it('does not report suspension if persistence fails', async () => {
  table.maybeSingle
    .mockResolvedValueOnce({ data: { id: 'a', status: 'active' } })
    .mockResolvedValueOnce({ error: new Error('failed') });
  expect((await workspace(request({ action: 'suspend' }))).status).toBe(500);
  expect(log).not.toHaveBeenCalled();
});
it('rejects concurrent changes', async () => {
  table.maybeSingle
    .mockResolvedValueOnce({ data: { id: 'a', status: 'suspended' } })
    .mockResolvedValueOnce({ data: null });
  expect((await workspace(request({ action: 'unsuspend' }))).status).toBe(409);
  expect(log).not.toHaveBeenCalled();
});
it('does not log a nonexistent plan as changed', async () => {
  table.maybeSingle.mockResolvedValueOnce({ data: null });
  expect(
    (await plan(request({ id: 'missing', is_active: false }))).status
  ).toBe(404);
  expect(log).not.toHaveBeenCalled();
});
it('preserves remaining trial time', async () => {
  const expiry = Date.now() + 864000000;
  table.maybeSingle
    .mockResolvedValueOnce({
      data: {
        id: 'a',
        status: 'trialing',
        trial_ends_at: new Date(expiry).toISOString(),
      },
    })
    .mockResolvedValueOnce({ data: { id: 'a' } });
  const res = await subscription(
    request({ action: 'extend_trial', trialDays: 2 })
  );
  expect((await res.json()).trial_ends_at).toBe(
    new Date(expiry + 172800000).toISOString()
  );
  expect(log).toHaveBeenCalledOnce();
});
it('reports failed activation without writing a success event', async () => {
  table.maybeSingle.mockResolvedValueOnce({ data: null });
  table.single.mockResolvedValueOnce({ error: new Error('failed') });
  expect(
    (await subscription(request({ action: 'activate', planId: 'p' }))).status
  ).toBe(500);
  expect(log).not.toHaveBeenCalled();
});
