import { decrypt, encrypt } from '@/lib/whatsapp/encryption';
import { billingAdmin } from '@/lib/billing/admin-client';

const API_BASE = 'https://api.salla.dev/admin/v2';
const TOKEN_URL = 'https://accounts.salla.sa/oauth2/token';

interface SallaConnection {
  id: string;
  account_id: string;
  merchant_id: string;
  status: string;
  access_token_encrypted: string | null;
  refresh_token_encrypted: string | null;
  token_expires_at: string | null;
  refresh_locked_until: string | null;
}

interface SallaTokenResponse {
  access_token?: unknown;
  refresh_token?: unknown;
  expires_in?: unknown;
  scope?: unknown;
}

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}

async function postTokenForm(
  form: URLSearchParams
): Promise<SallaTokenResponse> {
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      accept: 'application/json',
    },
    body: form,
    signal: AbortSignal.timeout(15_000),
  });
  const payload = (await response.json().catch(() => null)) as
    SallaTokenResponse | { data?: SallaTokenResponse } | null;
  if (!response.ok || !payload)
    throw new Error(`Salla token request failed (${response.status})`);
  const wrapped = 'data' in payload && payload.data ? payload.data : payload;
  return wrapped as SallaTokenResponse;
}

function expiresAt(expiresIn: unknown): string {
  const seconds =
    typeof expiresIn === 'number' && Number.isFinite(expiresIn)
      ? expiresIn
      : 14 * 24 * 60 * 60;
  if (seconds <= 0) throw new Error('Salla returned an invalid token expiry');
  return new Date(Date.now() + seconds * 1000).toISOString();
}

export async function exchangeSallaAuthorizationCode(code: string): Promise<{
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  scopes: string[];
}> {
  const clientId = requiredEnv('SALLA_CLIENT_ID');
  const clientSecret = requiredEnv('SALLA_CLIENT_SECRET');
  const appUrl = requiredEnv('APP_URL').replace(/\/+$/, '');
  const form = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: `${appUrl}/api/integrations/salla/callback`,
    code,
  });
  const result = await postTokenForm(form);
  if (
    typeof result.access_token !== 'string' ||
    typeof result.refresh_token !== 'string'
  ) {
    throw new Error('Salla did not return both access and refresh tokens');
  }
  return {
    accessToken: result.access_token,
    refreshToken: result.refresh_token,
    expiresAt: expiresAt(result.expires_in),
    scopes:
      typeof result.scope === 'string'
        ? result.scope.split(/\s+/).filter(Boolean)
        : [],
  };
}

async function loadConnection(accountId: string): Promise<SallaConnection> {
  const { data, error } = await billingAdmin()
    .from('salla_connections')
    .select('*')
    .eq('account_id', accountId)
    .eq('status', 'connected')
    .maybeSingle();
  if (error || !data)
    throw new Error('Salla is not connected for this workspace');
  return data as SallaConnection;
}

async function refreshSallaToken(
  connection: SallaConnection
): Promise<SallaConnection> {
  const db = billingAdmin();
  const now = new Date();
  const lockUntil = new Date(now.getTime() + 60_000).toISOString();
  const { data: claimed, error: lockError } = await db
    .from('salla_connections')
    .update({ refresh_locked_until: lockUntil })
    .eq('id', connection.id)
    .eq('status', 'connected')
    .eq('refresh_token_encrypted', connection.refresh_token_encrypted)
    .or(
      `refresh_locked_until.is.null,refresh_locked_until.lt.${now.toISOString()}`
    )
    .select('*')
    .maybeSingle();
  if (lockError) throw new Error('Could not acquire Salla token refresh lock');

  if (!claimed) {
    for (let attempt = 0; attempt < 5; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      const current = await loadConnection(connection.account_id);
      if (
        current.token_expires_at &&
        Date.parse(current.token_expires_at) > Date.now() + 60_000
      ) {
        return current;
      }
    }
    throw new Error(
      'Salla token refresh is already in progress; retry shortly'
    );
  }

  try {
    if (!connection.refresh_token_encrypted)
      throw new Error('Salla refresh token is unavailable');
    const form = new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: requiredEnv('SALLA_CLIENT_ID'),
      client_secret: requiredEnv('SALLA_CLIENT_SECRET'),
      refresh_token: decrypt(connection.refresh_token_encrypted),
    });
    const result = await postTokenForm(form);
    if (
      typeof result.access_token !== 'string' ||
      typeof result.refresh_token !== 'string'
    ) {
      throw new Error('Salla did not rotate both tokens');
    }
    const { data: updated, error } = await db
      .from('salla_connections')
      .update({
        access_token_encrypted: encrypt(result.access_token),
        refresh_token_encrypted: encrypt(result.refresh_token),
        token_expires_at: expiresAt(result.expires_in),
        refresh_locked_until: null,
        status: 'connected',
        updated_at: new Date().toISOString(),
      })
      .eq('id', connection.id)
      .eq('refresh_token_encrypted', connection.refresh_token_encrypted)
      .select('*')
      .maybeSingle();
    if (error) throw new Error('Could not persist rotated Salla credentials');
    if (updated) return updated as SallaConnection;
    return await loadConnection(connection.account_id);
  } catch (error) {
    await db
      .from('salla_connections')
      .update({ refresh_locked_until: null })
      .eq('id', connection.id)
      .eq('refresh_token_encrypted', connection.refresh_token_encrypted);
    const current = await loadConnection(connection.account_id).catch(
      () => null
    );
    if (
      current &&
      current.refresh_token_encrypted !== connection.refresh_token_encrypted &&
      current.token_expires_at &&
      Date.parse(current.token_expires_at) > Date.now()
    ) {
      return current;
    }
    throw error;
  }
}

export async function getSallaAccessToken(accountId: string): Promise<string> {
  let connection = await loadConnection(accountId);
  if (!connection.access_token_encrypted)
    throw new Error('Salla access token is unavailable');
  if (
    !connection.token_expires_at ||
    Date.parse(connection.token_expires_at) <= Date.now() + 5 * 60_000
  ) {
    connection = await refreshSallaToken(connection);
  }
  if (!connection.access_token_encrypted)
    throw new Error('Salla access token is unavailable');
  return decrypt(connection.access_token_encrypted);
}

export async function fetchSallaPage(
  path: 'products' | 'customers' | 'orders' | 'shipments' | 'carts/abandoned',
  accessToken: string,
  page: number
): Promise<{ items: Record<string, unknown>[]; totalPages: number }> {
  const url = new URL(`${API_BASE}/${path}`);
  url.searchParams.set('page', String(page));
  url.searchParams.set('per_page', '30');

  for (let attempt = 0; attempt < 4; attempt++) {
    const response = await fetch(url, {
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept: 'application/json',
      },
      signal: AbortSignal.timeout(20_000),
    });
    if (response.status === 429 && attempt < 3) {
      const retryAfter = Number(response.headers.get('retry-after'));
      const delay =
        Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(retryAfter * 1000, 30_000)
          : 1000 * 2 ** attempt;
      await new Promise((resolve) => setTimeout(resolve, delay));
      continue;
    }
    const payload = (await response.json().catch(() => null)) as {
      data?: unknown;
      pagination?: { totalPages?: unknown; currentPage?: unknown };
    } | null;
    if (!response.ok || !payload || !Array.isArray(payload.data)) {
      throw new Error(`Salla ${path} page ${page} failed (${response.status})`);
    }
    const totalPages = payload.pagination?.totalPages;
    const currentPage = payload.pagination?.currentPage;
    if (
      typeof totalPages !== 'number' ||
      !Number.isInteger(totalPages) ||
      (totalPages < page &&
        !(page === 1 && totalPages === 0 && payload.data.length === 0)) ||
      totalPages > 10_000 ||
      (currentPage !== undefined && currentPage !== page) ||
      payload.data.some(
        (item) => !item || typeof item !== 'object' || Array.isArray(item)
      )
    ) {
      throw new Error(`Salla ${path} returned invalid pagination metadata`);
    }
    return {
      items: payload.data as Record<string, unknown>[],
      totalPages: Math.max(totalPages, page),
    };
  }
  throw new Error(`Salla ${path} rate limit retry budget exhausted`);
}
