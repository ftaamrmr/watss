import { afterEach, expect, it, vi } from 'vitest';
import { createBrowserClient } from '@supabase/ssr';
import { GET } from '@/app/auth/callback/route';
import { finishRecovery } from '@/app/(auth)/reset-password/actions';
const jar = vi.hoisted(() => new Map<string, string>());
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => Array.from(jar, ([name, value]) => ({ name, value })),
    get: (key: string) => ({ value: jar.get(key) }),
    set: (name: string, value: string) => jar.set(name, value),
  }),
}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  jar.clear();
});
it('round trips the installed Supabase browser and server PKCE clients with simulated Auth HTTP responses', async () => {
  const url = 'https://fixture.example.test';
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', url);
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'dummy');
  const user = {
    id: 'abc',
    email: 'fixture@example.test',
    aud: 'authenticated',
    app_metadata: {},
    user_metadata: {},
  };
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (input: string, options: RequestInit) => {
    const path = new URL(input).pathname;
    calls.push(options.method + ' ' + path);
    if (path === '/auth/v1/recover') return Response.json({});
    if (path === '/auth/v1/token')
      return Response.json({
        user,
        access_token: 'test-access',
        refresh_token: 'test-refresh',
        token_type: 'bearer',
        expires_in: 3600,
      });
    if (path === '/auth/v1/user') return Response.json(user);
    throw Error('Unexpected request');
  });
  const browser = createBrowserClient(url, 'dummy', {
    isSingleton: false,
    cookies: {
      getAll: () => Array.from(jar, ([name, value]) => ({ name, value })),
      setAll: (items) =>
        items.forEach(({ name, value }) => jar.set(name, value)),
    },
  });
  const { error } = await browser.auth.resetPasswordForEmail(user.email, {
    redirectTo: url + '/auth/callback?next=/reset-password',
  });
  expect(error).toBeNull();
  const res = await GET(
    new Request(url + '/auth/callback?next=/reset-password&code=fixture')
  );
  expect(res.headers.get('location')).toBe('/reset-password');
  expect(await finishRecovery('new-password', 'new-password')).toBe('saved');
  expect(calls).toContain('PUT /auth/v1/user');
});
