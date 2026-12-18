import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { GET } from '@/app/auth/callback/route';
import {
  verifyRecovery,
  finishRecovery,
} from '@/app/(auth)/reset-password/actions';
import { recoveryClient } from './recovery';
const { auth, jar } = vi.hoisted(() => ({
  auth: {
    exchangeCodeForSession: vi.fn(),
    getSession: vi.fn(),
    getUser: vi.fn(),
    updateUser: vi.fn(),
    verifyOtp: vi.fn(),
  },
  jar: new Map<string, string>(),
}));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (k: string) => ({ value: jar.get(k) }),
    set: (k: string, v: string) => jar.set(k, v),
  }),
}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth }),
}));
const session = { access_token: 'fixture-token' };
const callback = (q = 'code=example&next=/reset-password') =>
  GET(new Request('https://example.test/auth/callback?' + q));
beforeEach(() => {
  vi.resetAllMocks();
  jar.clear();
  auth.exchangeCodeForSession.mockResolvedValue({
    data: { session, redirectType: 'recovery' },
  });
  auth.getSession.mockResolvedValue({ data: { session } });
  auth.getUser.mockResolvedValue({ data: { user: { id: 'test' } } });
  auth.updateUser.mockResolvedValue({ error: null });
  auth.verifyOtp.mockResolvedValue({ data: { session } });
});
afterEach(() => {
  vi.useRealTimers();
});
it('uses only the fixed reset route and clears the marker after a save', async () => {
  const res = await callback();
  expect(res.headers.get('location')).toBe('/reset-password');
  expect(res.headers.get('cache-control')).toContain('no-store');
  expect(await finishRecovery('example-pass', 'example-pass')).toBe('saved');
  expect(await recoveryClient()).toBeNull();
  expect(auth.updateUser).toHaveBeenCalledTimes(1);
});
it.each([
  'code=a&next=https://example.test',
  'next=/reset-password',
  'error=expired&code=a&next=/reset-password',
])('declines invalid callback %s', async (q) => {
  expect((await callback(q)).headers.get('location')).toBe(
    '/forgot-password?expired=1'
  );
  expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
});
it('ignores a normal sign-in session', async () => {
  auth.exchangeCodeForSession.mockResolvedValue({
    data: { session, redirectType: null },
  });
  await callback();
  expect(await recoveryClient()).toBeNull();
});
it('verifies recovery OTP with the correct email', async () => {
  expect(await verifyRecovery('a@example.test', 'abc')).toBe(false);
  expect(await verifyRecovery('a@example.test', '012345')).toBe(true);
  expect(auth.verifyOtp).toHaveBeenCalledWith({
    email: 'a@example.test',
    token: '012345',
    type: 'recovery',
  });
  expect(await recoveryClient()).not.toBeNull();
});
it('rejects expired recovery even if cookie is retained', async () => {
  vi.useFakeTimers();
  await callback();
  vi.advanceTimersByTime(901000);
  expect(await recoveryClient()).toBeNull();
});
it('requires the same verified session', async () => {
  await callback();
  auth.getSession.mockResolvedValue({
    data: { session: { access_token: 'other' } },
  });
  expect(await finishRecovery('example-pass', 'example-pass')).toBe('expired');
  expect(auth.updateUser).not.toHaveBeenCalled();
});
it('does not send mismatched passwords or invalid sessions', async () => {
  await callback();
  expect(await finishRecovery('example-pass', 'example-other')).toBe('invalid');
  auth.getUser.mockResolvedValue({ data: { user: null }, error: {} });
  expect(await finishRecovery('example-pass', 'example-pass')).toBe('expired');
  expect(auth.updateUser).not.toHaveBeenCalled();
});
