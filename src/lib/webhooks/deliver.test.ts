import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

vi.mock('@/lib/whatsapp/encryption', () => ({
  decrypt: (s: string) => s,
  encrypt: (s: string) => s,
}));

// Control the SSRF guard per-test.
vi.mock('@/lib/webhooks/ssrf', () => ({
  isDeliverableUrl: vi.fn(async () => true),
}));

import { dispatchWebhookEvent, drainWebhookJobs } from './deliver';
import { isDeliverableUrl } from './ssrf';

interface Row {
  id: string;
  url: string;
  secret: string;
}
const emptyCalls = () => ({ rpc: vi.fn() });

function makeDb(rows: Row[], calls: ReturnType<typeof emptyCalls>) {
  calls.rpc.mockImplementation(async (name: string) => ({
    data:
      name === 'claim_webhook_jobs'
        ? rows.map((row) => ({
            ...row,
            job_id: 'job',
            token: 'lease',
            payload: {
              id: '00000000-0000-4000-8000-000000000000',
              event: 'message.received',
              account_id: 'acct-1',
              data: { x: 1 },
            },
          }))
        : true,
    error: null,
  }));
  return calls as unknown as SupabaseClient;
}

beforeEach(() => {
  vi.mocked(isDeliverableUrl).mockResolvedValue(true);
  vi.stubGlobal('fetch', vi.fn());
});
afterEach(() => vi.unstubAllGlobals());

describe('dispatchWebhookEvent', () => {
  it('signs + POSTs (no redirect follow) and resets failure_count on success', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, status: 200 } as Response);
    vi.stubGlobal('fetch', fetchMock);
    const calls = emptyCalls();

    await dispatchWebhookEvent(
      makeDb([{ id: 'a', url: 'https://a.test/hook', secret: 's1' }], calls),
      'acct-1',
      'message.received',
      { x: 1 }
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, opts] = fetchMock.mock.calls[0];
    expect(url).toBe('https://a.test/hook');
    expect(opts.redirect).toBe('manual');
    expect(opts.headers['X-Wacrm-Event']).toBe('message.received');
    expect(opts.headers['X-Wacrm-Signature']).toMatch(
      /^t=\d+,v1=[0-9a-f]{64}$/
    );
    // Payload carries a dedupe id.
    expect(JSON.parse(opts.body).id).toMatch(/[0-9a-f-]{36}/);
    expect(calls.rpc).toHaveBeenCalledWith('claim_webhook_jobs', {
      p_account: 'acct-1',
      p_event: 'message.received',
      p_data: { x: 1 },
    });
    expect(calls.rpc).toHaveBeenCalledWith('finish_webhook_job', {
      p_job: 'job',
      p_token: 'lease',
      p_ok: true,
    });
  });

  it('records an atomic failure (RPC) when the endpoint errors', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 500 } as Response)
    );
    const calls = emptyCalls();

    await dispatchWebhookEvent(
      makeDb([{ id: 'b', url: 'https://b.test/hook', secret: 's2' }], calls),
      'acct-1',
      'message.received',
      {}
    );

    expect(calls.rpc).toHaveBeenCalledWith('finish_webhook_job', {
      p_job: 'job',
      p_token: 'lease',
      p_ok: false,
    });
  });

  it('blocks a non-public target (SSRF guard) without fetching', async () => {
    vi.mocked(isDeliverableUrl).mockResolvedValue(false);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const calls = emptyCalls();

    await dispatchWebhookEvent(
      makeDb([{ id: 'c', url: 'https://127.0.0.1/hook', secret: 's3' }], calls),
      'acct-1',
      'message.received',
      {}
    );

    expect(fetchMock).not.toHaveBeenCalled();
    expect(calls.rpc).toHaveBeenCalledWith('finish_webhook_job', {
      p_job: 'job',
      p_token: 'lease',
      p_ok: false,
    });
  });

  it('does nothing when no endpoints are subscribed', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const calls = emptyCalls();
    await dispatchWebhookEvent(
      makeDb([], calls),
      'acct-1',
      'message.received',
      {}
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(calls.rpc).toHaveBeenCalledTimes(1);
  });
});

it('retains the same envelope on scheduled retry after timeout', async () => {
  const fetchMock = vi
    .fn()
    .mockRejectedValueOnce(new Error('timeout'))
    .mockResolvedValueOnce({ ok: true });
  vi.stubGlobal('fetch', fetchMock);
  const db = makeDb(
    [{ id: 'a', url: 'https://a.test/hook', secret: 's' }],
    emptyCalls()
  );
  expect((await drainWebhookJobs(db)).failed).toBe(1);
  expect((await drainWebhookJobs(db)).delivered).toBe(1);
  expect(fetchMock.mock.calls[0][1].body).toEqual(
    fetchMock.mock.calls[1][1].body
  );
});
