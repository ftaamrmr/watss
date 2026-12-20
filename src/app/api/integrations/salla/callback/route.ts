import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { encrypt } from '@/lib/whatsapp/encryption';
import { billingAdmin } from '@/lib/billing/admin-client';
import { exchangeSallaAuthorizationCode } from '@/lib/salla/client';

function integrationsUrl(outcome: string): URL {
  const appUrl = process.env.APP_URL;
  if (!appUrl) throw new Error('APP_URL is not configured');
  const url = new URL('/integrations/salla', appUrl);
  url.searchParams.set('connection', outcome);
  return url;
}

function stringValue(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isSafeInteger(value))
    return String(value);
  return null;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (url.searchParams.has('error')) {
    return NextResponse.redirect(integrationsUrl('authorization_denied'));
  }
  if (!code || !state || state.length > 256) {
    return NextResponse.redirect(integrationsUrl('invalid_callback'));
  }

  const db = billingAdmin();
  const stateHash = createHash('sha256').update(state).digest('hex');
  const { data: oauthState, error: stateError } = await db
    .from('salla_oauth_states')
    .update({ consumed_at: new Date().toISOString() })
    .eq('state_hash', stateHash)
    .is('consumed_at', null)
    .gt('expires_at', new Date().toISOString())
    .select('account_id')
    .maybeSingle();
  if (stateError || !oauthState) {
    return NextResponse.redirect(integrationsUrl('invalid_state'));
  }

  try {
    const tokens = await exchangeSallaAuthorizationCode(code);
    const response = await fetch('https://api.salla.dev/admin/v2/store/info', {
      headers: {
        authorization: `Bearer ${tokens.accessToken}`,
        accept: 'application/json',
      },
      signal: AbortSignal.timeout(15_000),
    });
    const storePayload = (await response.json().catch(() => null)) as {
      data?: { id?: unknown; name?: unknown; domain?: unknown };
    } | null;
    if (!response.ok || !storePayload?.data) {
      throw new Error(`Salla store verification failed (${response.status})`);
    }
    const merchantId = stringValue(storePayload.data.id);
    if (!merchantId) throw new Error('Salla store identity was missing');

    const { error: saveError } = await db.from('salla_connections').upsert(
      {
        account_id: oauthState.account_id,
        merchant_id: merchantId,
        store_name:
          stringValue(storePayload.data.name) ??
          stringValue(storePayload.data.domain),
        status: 'connected',
        access_token_encrypted: encrypt(tokens.accessToken),
        refresh_token_encrypted: encrypt(tokens.refreshToken),
        token_expires_at: tokens.expiresAt,
        granted_scopes: tokens.scopes,
        connected_at: new Date().toISOString(),
        refresh_locked_until: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'account_id' }
    );
    if (saveError) {
      if (saveError.code === '23505') {
        return NextResponse.redirect(
          integrationsUrl('merchant_already_connected')
        );
      }
      throw new Error('Could not save Salla connection');
    }
    return NextResponse.redirect(integrationsUrl('connected'));
  } catch (error) {
    console.error(
      '[salla] OAuth callback failed:',
      error instanceof Error ? error.message : 'unknown error'
    );
    return NextResponse.redirect(integrationsUrl('connection_failed'));
  }
}
