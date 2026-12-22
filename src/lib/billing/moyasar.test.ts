import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getPaymentProvider } from './provider';
import { MoyasarUnavailable } from './moyasar';

const { insert, select } = vi.hoisted(() => ({
  insert: vi.fn(),
  select: vi.fn(),
}));
vi.mock('./admin-client', () => ({
  billingAdmin: () => ({ from: () => ({ insert, select }) }),
}));
const request = vi.fn();
const id = '30000000-0000-4000-8000-000000000003';
const payment = '40000000-0000-4000-8000-000000000004';
const secret = 'a'.repeat(32);
const details = { amount: 14900, currency: 'SAR', metadata: { order_id: id } };
const event = {
  type: 'payment_paid',
  live: false,
  secret_token: secret,
  data: { id: payment, ...details },
};
beforeEach(() => {
  vi.stubEnv('PAYMENT_PROVIDER', 'moyasar_sandbox');
  vi.stubEnv('BILLING_ENVIRONMENT', 'sandbox');
  vi.stubEnv('MOYASAR_SECRET_KEY', 'sk_test_placeholder');
  vi.stubEnv('MOYASAR_WEBHOOK_SECRET', secret);
  vi.stubEnv('APP_URL', 'https://sandbox.example.test');
  vi.stubGlobal('fetch', request);
  select.mockReturnValue({
    eq: () => ({
      maybeSingle: () => ({
        data: {
          id,
          checkout_id: id,
          account_id: 'A',
          amount_minor: 14900,
        },
      }),
    }),
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});
it('disables live keys and production billing', () => {
  expect(getPaymentProvider().isConfigured()).toBe(true);
  vi.stubEnv('BILLING_ENVIRONMENT', 'production');
  expect(getPaymentProvider().isConfigured()).toBe(false);
  vi.stubEnv('BILLING_ENVIRONMENT', 'sandbox');
  vi.stubEnv('MOYASAR_SECRET_KEY', 'sk_live_placeholder');
  expect(getPaymentProvider().isConfigured()).toBe(false);
});
it('binds hosted checkout to a private order', async () => {
  request.mockImplementationOnce((_, options) =>
    Response.json({
      ...JSON.parse(options.body),
      id,
      status: 'open',
      url: 'https://checkout.moyasar.com/c/' + id,
    })
  );
  insert.mockResolvedValueOnce({ error: null });
  const session = await getPaymentProvider().createCheckout({
    accountId: 'A',
    amountMinor: 14900,
    currency: 'SAR',
    planId: 'starter',
    billingCycle: 'monthly',
    successUrl: 'https://sandbox.example.test',
    cancelUrl: 'https://sandbox.example.test',
  });
  expect(session.providerSessionId).toBe(id);
  expect(insert).toHaveBeenCalledWith(
    expect.objectContaining({
      amount_minor: 14900,
      account_id: 'A',
      plan_id: 'starter',
    })
  );
});
it.each([{ live: true }, { secret_token: 'invalid' }])(
  'rejects unauthenticated and live events',
  async (change) => {
    await expect(
      getPaymentProvider().verifyWebhook(
        JSON.stringify({ ...event, ...change }),
        new Headers()
      )
    ).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  }
);
it.each([14900, 1])(
  'checks paid amount against the saved order (%i)',
  async (amount) => {
    request
      .mockResolvedValueOnce(
        Response.json({
          ...details,
          id,
          status: 'completed',
          payment_id: payment,
          completed_at: '2026-12-12T12:00:00Z',
        })
      )
      .mockResolvedValueOnce(
        Response.json({ ...details, id: payment, amount, status: 'paid' })
      );
    const result = getPaymentProvider().verifyWebhook(
      JSON.stringify(event),
      new Headers()
    );
    if (amount === 1) await expect(result).rejects.toThrow(MoyasarUnavailable);
    else
      await expect(result).resolves.toMatchObject({
        accountId: 'A',
        eventId: payment,
      });
  }
);
