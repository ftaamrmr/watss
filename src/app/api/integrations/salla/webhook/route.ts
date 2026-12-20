import { NextResponse } from 'next/server'
import { billingAdmin } from '@/lib/billing/admin-client'
import { sallaWebhookEventHash, verifySallaWebhookSignature } from '@/lib/salla/security'
import { sallaSyncEntityFromWebhook } from '@/lib/salla/webhook-events'

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

function idString(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim()
  if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value)
  return null
}

function entityPayload(body: Record<string, unknown>, entity: string): Record<string, unknown> | null {
  const data = asObject(body.data)
  if (entity === 'abandoned_cart') {
    return asObject(data?.cart) ?? asObject(data?.abandoned_cart) ?? data
  }
  return asObject(data?.[entity]) ?? data
}

export async function POST(request: Request) {
  const rawBody = await request.text()
  const strategy = request.headers.get('x-salla-security-strategy')
  if (
    (strategy && strategy.toLowerCase() !== 'signature') ||
    !verifySallaWebhookSignature(
      rawBody,
      request.headers.get('x-salla-signature'),
      process.env.SALLA_WEBHOOK_SECRET,
    )
  ) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
  }

  let body: Record<string, unknown>
  try {
    const parsed: unknown = JSON.parse(rawBody)
    const record = asObject(parsed)
    if (!record) throw new Error('Expected object')
    body = record
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 })
  }

  const eventType = request.headers.get('x-salla-event') ?? idString(body.event)
  const data = asObject(body.data)
  const merchant = asObject(body.merchant) ?? asObject(data?.merchant)
  const merchantId =
    idString(body.merchant_id) ??
    idString(merchant?.id) ??
    idString(data?.merchant_id)
  if (!eventType || !merchantId) {
    return NextResponse.json({ error: 'Missing event or merchant identity' }, { status: 400 })
  }

  const eventHash = sallaWebhookEventHash(eventType, merchantId, rawBody)
  const db = billingAdmin()
  const { data: claim, error: claimError } = await db.rpc('claim_salla_webhook_event', {
    p_event_hash: eventHash,
    p_merchant_id: merchantId,
    p_event_type: eventType,
  })
  if (claimError || !claim || typeof claim !== 'object') {
    console.error('[salla webhook] failed to persist idempotency record')
    return NextResponse.json({ error: 'Could not accept event' }, { status: 500 })
  }
  const claimResult = claim as { event_id?: unknown; claimed?: unknown; duplicate?: unknown }
  if (!claimResult.claimed || typeof claimResult.event_id !== 'string') {
    if ((claim as { status?: unknown }).status === 'processing') {
      return NextResponse.json({ error: 'Event is already processing' }, {
        status: 503,
        headers: { 'Retry-After': '60' },
      })
    }
    return NextResponse.json({ ok: true, duplicate: true })
  }
  const eventRecordId = claimResult.event_id

  try {
    const { data: connection, error: connectionError } = await db
      .from('salla_connections')
      .select('id, account_id, status')
      .eq('merchant_id', merchantId)
      .maybeSingle()
    if (connectionError) throw new Error('Could not resolve Salla merchant')

    if (connection && /uninstall/i.test(eventType)) {
      const { error } = await db
        .from('salla_connections')
        .update({
          status: 'uninstalled',
          access_token_encrypted: null,
          refresh_token_encrypted: null,
          token_expires_at: null,
          refresh_locked_until: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', connection.id)
        .eq('account_id', connection.account_id)
      if (error) throw new Error('Could not revoke Salla connection')
      const { error: deleteError } = await db
        .from('salla_sync_records')
        .delete()
        .eq('account_id', connection.account_id)
        .eq('merchant_id', merchantId)
      if (deleteError) throw new Error('Could not delete Salla merchant data')
    } else if (connection?.status === 'connected') {
      const kind = sallaSyncEntityFromWebhook(eventType)
      if (kind) {
        const entity = entityPayload(body, kind)
        const externalId = idString(entity?.id)
        if (entity && externalId) {
          if (eventType.endsWith('.deleted') && kind === 'customer') {
            const { error } = await db
              .from('salla_sync_records')
              .delete()
              .eq('account_id', connection.account_id)
              .eq('merchant_id', merchantId)
              .eq('entity_type', kind)
              .eq('external_id', externalId)
            if (error) throw new Error('Could not remove deleted Salla customer')
          } else {
            const { error } = await db.from('salla_sync_records').upsert({
              account_id: connection.account_id,
              merchant_id: merchantId,
              entity_type: kind,
              external_id: externalId,
              data: entity,
              source_updated_at: typeof entity.updated_at === 'string' ? entity.updated_at : null,
              deleted_at: eventType.endsWith('.deleted') ? new Date().toISOString() : null,
              synced_at: new Date().toISOString(),
            }, { onConflict: 'account_id,merchant_id,entity_type,external_id' })
            if (error) throw new Error('Could not apply Salla entity event')
          }
        }
      }
    }

    const { error: processedError } = await db
      .from('salla_webhook_events')
      .update({ status: 'processed', processed_at: new Date().toISOString() })
      .eq('id', eventRecordId)
    if (processedError) throw new Error('Could not finalize Salla event')
    return NextResponse.json({ ok: true, duplicate: false })
  } catch (error) {
    await db
      .from('salla_webhook_events')
      .update({
        status: 'failed',
        last_error: error instanceof Error ? error.message.slice(0, 500) : 'Event failed',
      })
      .eq('id', eventRecordId)
    console.error('[salla webhook] event processing failed')
    return NextResponse.json({ error: 'Event processing failed' }, { status: 500 })
  }
}
