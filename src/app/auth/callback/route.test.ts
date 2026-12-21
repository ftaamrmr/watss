import { expect, it, vi } from 'vitest';
import { GET } from './route';

const exchange = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { exchangeCodeForSession: exchange } }),
}));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(path);
  },
}));

const join = '/join/' + 'a'.repeat(43);

it.each([
  [join, join],
  ['/reset-password', '/reset-password'],
  ['/dashboard', '/dashboard'],
  ['//example.com', '/dashboard'],
  [join + '/../other', '/dashboard'],
])(
  'exchanges the code and limits the destination for %s',
  async (next, target) => {
    exchange.mockResolvedValueOnce({ error: null });
    const request = new Request(
      'https://store.test/auth/callback?code=abc&next=' +
        encodeURIComponent(next)
    );
    await expect(GET(request)).rejects.toMatchObject({ message: target });
    expect(exchange).toHaveBeenCalledWith('abc');
  }
);

it('rejects missing or expired codes', async () => {
  const url = 'https://store.test/auth/callback';
  expect((await GET(new Request(url))).status).toBe(400);
  expect(exchange).not.toHaveBeenCalled();
  exchange.mockResolvedValueOnce({ error: new Error('expired') });
  expect((await GET(new Request(url + '?code=old'))).status).toBe(400);
});
