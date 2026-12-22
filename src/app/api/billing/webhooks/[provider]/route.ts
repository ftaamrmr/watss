import { NextResponse } from 'next/server';
import {
  getPaymentProvider,
  PaymentProviderUnavailable,
} from '@/lib/billing/provider';
import { MoyasarUnavailable } from '@/lib/billing/moyasar';
import { hashPayload } from '@/lib/billing/events';
import { billingAdmin } from '@/lib/billing/admin-client';

// A verified event and its subscription update are committed together.
// A failing transaction remains retryable; a committed duplicate is a no-op.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ provider: string }> }
) {
  const { provider: providerCode } = await params;
  const provider = getPaymentProvider(providerCode);
  if (!provider.isConfigured()) {
    return NextResponse.json(
      { error: 'Provider not configured' },
      { status: 503 }
    );
  }
  let event;
  try {
    event = await provider.verifyWebhook(await request.text(), request.headers);
  } catch (err) {
    if (err instanceof MoyasarUnavailable) {
      return NextResponse.json(
        { error: 'Provider verification unavailable' },
        { status: 503 }
      );
    }
    if (err instanceof PaymentProviderUnavailable) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
  }
  try {
    if (provider.code === 'moyasar_sandbox') {
      if (event.eventType === 'webhook_verification')
        return NextResponse.json({ ok: true });
      const { data, error } = await billingAdmin().rpc(
        'apply_moyasar_test_payment',
        {
          p_order: event.payload.order_id,
          p_payment: event.eventId,
          p_paid_at: event.occurredAt,
          p_hash: hashPayload(event.payload),
        }
      );
      if (error) throw error;
      return NextResponse.json({
        ok: true,
        duplicate: data === 'duplicate',
        ignored: data === 'ignored',
      });
    }
    const { data, error } = await billingAdmin().rpc(
      'apply_verified_billing_event',
      {
        p_provider: provider.code,
        p_event_id: event.eventId,
        p_event_type: event.eventType,
        p_account_id: event.accountId,
        p_provider_subscription_id: event.providerSubscriptionId,
        p_payload_hash: hashPayload(event.payload),
        p_occurred_at: event.occurredAt ?? null,
        p_period_start: event.periodStart ?? null,
        p_period_end: event.periodEnd ?? null,
      }
    );
    if (error) throw error;
    return NextResponse.json({
      ok: true,
      duplicate: data === 'duplicate',
      ignored: data === 'ignored',
    });
  } catch (err) {
    console.error('[billing webhook] transactional processing failed', err);
    return NextResponse.json({ error: 'Processing failed' }, { status: 500 });
  }
}
