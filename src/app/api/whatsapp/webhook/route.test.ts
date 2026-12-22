import { createHmac } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { POST } from './route';
import { notifySent } from '@/lib/whatsapp/status-notifications';

const { from, dispatch, after, rpc } = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  dispatch: vi.fn(),
  after: vi.fn(),
}));
vi.mock('next/server', async (original) => ({
  ...(await original<typeof import('next/server')>()),
  after,
}));
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ from, rpc }),
}));
vi.mock('@/lib/webhooks/deliver', () => ({ dispatchWebhookEvent: dispatch }));

async function receive(phone: string, status = 'read') {
  const accounts = ['A', 'B'];
  from.mockImplementation((name: string) => {
    if (name !== 'whatsapp_config') throw new Error('Unexpected client query');
    return {
      select: () => ({
        eq(key: string, filter: string) {
          return {
            data:
              key === 'phone_number_id' && accounts.includes(filter)
                ? [{ account_id: 'account-' + filter, phone_number_id: filter }]
                : [],
          };
        },
      }),
    };
  });
  const value = {
    metadata: { phone_number_id: phone },
    statuses: [{ id: 'shared', status, timestamp: '1700000000' }],
  };
  const body = JSON.stringify({
    entry: [{ changes: [{ field: 'messages', value }] }],
  });
  const signature = createHmac('sha256', process.env.META_APP_SECRET!)
    .update(body)
    .digest('hex');
  const response = await POST(
    new Request('https://example.test/api/whatsapp/webhook', {
      method: 'POST',
      body,
      headers: { 'x-hub-signature-256': 'sha256=' + signature },
    })
  );
  expect(response.status).toBe(200);
  await after.mock.calls.at(-1)![0]();
}

it.each(['sent', 'delivered', 'read', 'failed'])(
  'uses the receiving number to scope %s and notify only the correct store',
  async (status) => {
    rpc.mockResolvedValueOnce({
      data: [{ conversation_id: 'conv-B', status }],
    });
    await receive('B', status);
    expect(rpc).toHaveBeenCalledExactlyOnceWith('reconcile_whatsapp_status', {
      p_account: 'account-B',
      p_meta: 'shared',
      p_status: status,
      p_occurred_at: '2023-11-14T22:13:20.000Z',
    });
    expect(dispatch).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      'account-B',
      'message.status_updated',
      { whatsapp_message_id: 'shared', conversation_id: 'conv-B', status }
    );
  }
);

it.each(['unknown', ''])('ignores unassigned numbers (%s)', async (phone) => {
  await receive(phone);
  expect(rpc).not.toHaveBeenCalled();
  expect(dispatch).not.toHaveBeenCalled();
});

it('ignores statuses outside the accepted Meta lifecycle', async () => {
  await receive('A', 'unrecognized');
  expect(rpc).not.toHaveBeenCalled();
  expect(dispatch).not.toHaveBeenCalled();
});

it('flushes early receipts in order when the outbound message commits', async () => {
  rpc
    .mockResolvedValueOnce({ data: [] })
    .mockResolvedValueOnce({ data: [] })
    .mockResolvedValueOnce({
      data: [
        { conversation_id: 'conv-B', status: 'delivered' },
        { conversation_id: 'conv-B', status: 'read' },
      ],
    })
    .mockResolvedValueOnce({ data: [] });
  await receive('B', 'delivered');
  await receive('B', 'read');
  expect(dispatch).not.toHaveBeenCalled();
  await notifySent('account-B', 'shared', false);
  expect(rpc).toHaveBeenLastCalledWith('reconcile_whatsapp_status', {
    p_account: 'account-B',
    p_meta: 'shared',
    p_status: null,
    p_occurred_at: null,
  });
  await receive('B', 'read');
  expect(dispatch.mock.calls.map((call) => call[3].status)).toEqual([
    'delivered',
    'read',
  ]);
});

it('does not resend the message or emit an invented event on a database error', async () => {
  rpc.mockResolvedValueOnce({ error: { message: 'database unavailable' } });
  await expect(
    notifySent('account-A', 'shared', false)
  ).resolves.toBeUndefined();
  expect(dispatch).not.toHaveBeenCalled();
});
