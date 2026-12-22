import { expect, it, vi } from 'vitest';
import { GET } from './route';

const exchange = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { exchangeCodeForSession: exchange } }),
}));
const invite = 't'.repeat(43);
const confirm = (query: string) =>
  GET(new Request('https://store.test/auth/confirm?' + query));

it.each([
  ['code=abc', '/'],
  ['code=abc&invite=' + invite, '/join/' + invite],
  ['code=abc&invite=//other.test&next=/reset-password', '/'],
])(
  'confirms only into onboarding or a valid invitation',
  async (query, path) => {
    exchange.mockResolvedValueOnce({ data: { session: {} }, error: null });
    const response = await confirm(query);
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(path);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(exchange).toHaveBeenCalledWith('abc');
  }
);

it('preserves a valid invitation after a failed exchange', async () => {
  exchange.mockRejectedValueOnce(new Error('sensitive'));
  const res = await confirm('code=abc&invite=' + invite);
  expect(res.headers.get('location')).toBe(
    '/login?confirmation=expired&invite=' + invite
  );
});

it.each(['', 'code=a&error=expired'])(
  'rejects incomplete verification',
  async (query) => {
    expect((await confirm(query)).headers.get('location')).toBe(
      '/login?confirmation=expired'
    );
    expect(exchange).not.toHaveBeenCalled();
  }
);
