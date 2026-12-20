import { afterEach, describe, expect, it, vi } from 'vitest';
import { exchangeSallaAuthorizationCode, fetchSallaPage } from './client';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('Salla authorization code exchange', () => {
  it('exchanges the code using the configured callback and reads returned scopes', async () => {
    vi.stubEnv('SALLA_CLIENT_ID', 'fixture-client');
    vi.stubEnv('SALLA_CLIENT_SECRET', 'fixture-secret');
    vi.stubEnv('APP_URL', 'https://example.test');
    const fetchMock = vi.fn().mockResolvedValue(Response.json({
      access_token: 'fixture-access',
      refresh_token: 'fixture-refresh',
      expires_in: 3600,
      scope: 'products.read shipping.read',
    }));
    vi.stubGlobal('fetch', fetchMock);
    const tokens = await exchangeSallaAuthorizationCode('fixture-code');
    expect(tokens.accessToken).toBe('fixture-access');
    expect(tokens.refreshToken).toBe('fixture-refresh');
    expect(tokens.scopes).toEqual(['products.read', 'shipping.read']);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('https://accounts.salla.sa/oauth2/token');
    expect(options.body.get('grant_type')).toBe('authorization_code');
    expect(options.body.get('redirect_uri')).toBe('https://example.test/api/integrations/salla/callback');
    expect(options.body.get('code')).toBe('fixture-code');
  });

  it('rejects a response without a refresh token', async () => {
    vi.stubEnv('SALLA_CLIENT_ID', 'fixture-client');
    vi.stubEnv('SALLA_CLIENT_SECRET', 'fixture-secret');
    vi.stubEnv('APP_URL', 'https://example.test');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ access_token: 'fixture-access' })));
    await expect(exchangeSallaAuthorizationCode('fixture-code')).rejects.toThrow(
      'both access and refresh tokens'
    );
  });
});

describe('Salla paginated sync', () => {
  it('fetches the documented shipments endpoint with pagination', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        data: [{ id: 1 }],
        pagination: { currentPage: 1, totalPages: 2 },
      })
    );
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchSallaPage('shipments', 'fixture-token', 1)).resolves.toEqual({
      items: [{ id: 1 }],
      totalPages: 2,
    });
    const url = fetchMock.mock.calls[0][0] as URL;
    expect(url.toString()).toBe(
      'https://api.salla.dev/admin/v2/shipments?page=1&per_page=30'
    );
  });

  it('accepts an empty collection with zero pages', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
      data: [], pagination: { currentPage: 1, totalPages: 0 },
    })));
    await expect(fetchSallaPage('shipments', 'fixture-token', 1)).resolves.toEqual({
      items: [], totalPages: 1,
    });
  });

  it.each([
    { data: [{ id: 1 }] },
    { data: [{ id: 1 }], pagination: { currentPage: 2, totalPages: 2 } },
    { data: [{ id: 1 }, null], pagination: { currentPage: 1, totalPages: 1 } },
  ])('rejects incomplete or malformed pages', async (payload) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(payload)));
    await expect(fetchSallaPage('orders', 'fixture-token', 1)).rejects.toThrow(
      'invalid pagination metadata'
    );
  });
});
