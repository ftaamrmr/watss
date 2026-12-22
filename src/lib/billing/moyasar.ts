import { randomUUID, timingSafeEqual } from 'node:crypto';
import { billingAdmin } from './admin-client';
import type {
  CheckoutParams,
  PaymentProvider,
  VerifiedWebhook,
} from './provider';

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const code = 'moyasar_sandbox';
export class MoyasarUnavailable extends Error {}

function configured() {
  return (
    process.env.PAYMENT_PROVIDER === code &&
    process.env.BILLING_ENVIRONMENT === 'sandbox' &&
    /^sk_test_[a-zA-Z0-9_-]+$/.test(process.env.MOYASAR_SECRET_KEY ?? '') &&
    (process.env.MOYASAR_WEBHOOK_SECRET?.length ?? 0) >= 24 &&
    /^https:\/\/[\w.-]+(:\d+)?\/?$/.test(process.env.APP_URL ?? '')
  );
}

async function api(path: string, body?: object) {
  if (!configured()) throw new MoyasarUnavailable();
  try {
    const response = await fetch('https://api.moyasar.com/v1/' + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization:
          'Basic ' +
          Buffer.from(process.env.MOYASAR_SECRET_KEY + ':').toString('base64'),
        'Content-Type': 'application/json',
      },
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) throw new MoyasarUnavailable();
    return await response.json();
  } catch {
    throw new MoyasarUnavailable();
  }
}

async function createCheckout(params: CheckoutParams) {
  const { amountMinor, accountId, planId, billingCycle } = params;
  if (
    !Number.isSafeInteger(amountMinor) ||
    amountMinor < 1 ||
    params.currency !== 'SAR'
  ) {
    throw new Error('Invalid price');
  }
  const order = randomUUID();
  const checkout = await api('checkouts', {
    amount: amountMinor,
    currency: 'SAR',
    description: 'Watss sandbox ' + billingCycle,
    success_url: params.successUrl,
    failure_url: params.cancelUrl,
    back_url: params.cancelUrl,
    metadata: { order_id: order },
  });
  if (
    !uuid.test(checkout.id) ||
    checkout.status !== 'open' ||
    checkout.currency !== 'SAR' ||
    checkout.amount !== amountMinor ||
    checkout.metadata?.order_id !== order ||
    new URL(checkout.url).origin !== 'https://checkout.moyasar.com'
  ) {
    throw new MoyasarUnavailable();
  }
  const { error } = await billingAdmin().from('moyasar_test_checkouts').insert({
    id: order,
    checkout_id: checkout.id,
    account_id: accountId,
    plan_id: planId,
    amount_minor: amountMinor,
    billing_cycle: billingCycle,
  });
  if (error) throw new MoyasarUnavailable();
  return { checkoutUrl: checkout.url, providerSessionId: checkout.id };
}

async function verifyWebhook(raw: string): Promise<VerifiedWebhook> {
  const event = JSON.parse(raw);
  const expected = Buffer.from(process.env.MOYASAR_WEBHOOK_SECRET ?? '');
  const received = Buffer.from(
    typeof event?.secret_token === 'string' ? event.secret_token : ''
  );
  if (
    !configured() ||
    expected.length !== received.length ||
    !timingSafeEqual(expected, received)
  ) {
    throw new Error('Invalid webhook token');
  }
  const data = event.data;
  if (
    event.type === 'webhook_verification' &&
    event.live !== true &&
    uuid.test(data?.webhook_id) &&
    /^\d{6}$/.test(data.verification_code)
  ) {
    const result = await api('webhooks/' + data.webhook_id + '/verify', {
      code: data.verification_code,
    });
    if (!result.verified || result.id !== data.webhook_id)
      throw new MoyasarUnavailable();
    return {
      eventId: event.id,
      eventType: 'webhook_verification',
      accountId: null,
      providerSubscriptionId: null,
      providerCustomerId: null,
      status: null,
      payload: {},
    };
  }
  if (
    event.type !== 'payment_paid' ||
    event.live !== false ||
    !uuid.test(data?.id) ||
    !uuid.test(data?.metadata?.order_id)
  ) {
    throw new Error('Unexpected event');
  }
  const { data: order, error } = await billingAdmin()
    .from('moyasar_test_checkouts')
    .select('id, checkout_id, account_id, amount_minor')
    .eq('id', data.metadata.order_id)
    .maybeSingle();
  if (error || !order) throw new MoyasarUnavailable();

  const [session, payment] = await Promise.all([
    api('checkouts/' + order.checkout_id),
    api('payments/' + data.id),
  ]);
  // Never trust redirect parameters or payment data from the webhook body.
  if (
    session.id !== order.checkout_id ||
    session.payment_id !== data.id ||
    session.status !== 'completed' ||
    payment.id !== data.id ||
    payment.status !== 'paid' ||
    !Number.isFinite(Date.parse(session.completed_at)) ||
    [payment, session].some(
      (item) =>
        item.amount !== order.amount_minor ||
        item.currency !== 'SAR' ||
        item.metadata?.order_id !== order.id
    ) ||
    payment.refunded > 0 ||
    payment.live === true
  )
    throw new MoyasarUnavailable();
  return {
    eventId: payment.id,
    eventType: 'payment.succeeded',
    accountId: order.account_id,
    providerSubscriptionId: null,
    providerCustomerId: null,
    status: 'active',
    occurredAt: session.completed_at,
    payload: {
      order_id: order.id,
      payment_id: payment.id,
      amount: payment.amount,
      currency: 'SAR',
    },
  };
}

// A hosted checkout purchases one period. No recurring mandate exists to cancel.
export const moyasarSandbox: PaymentProvider = {
  code,
  isConfigured: configured,
  createCheckout,
  verifyWebhook,
  async cancelSubscription() {},
  async getSubscription() {
    throw new Error('No recurring mandate');
  },
  async createCustomer() {
    throw new Error('Hosted checkout does not create a customer');
  },
};
