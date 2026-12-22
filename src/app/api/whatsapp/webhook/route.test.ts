import { createHmac } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { POST } from './route';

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
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ from, rpc }) }));
vi.mock('@/lib/webhooks/deliver', () => ({ dispatchWebhookEvent: dispatch }));

async function receive(phone: string, status = 'read', initial = 'sent') {
  const accounts = ['A', 'B'];
  const tables: Record<string, Record<string, string>[]> = {
    whatsapp_config: accounts.map((account_id) => ({
      account_id,
      phone_number_id: account_id,
    })),
    messages: accounts.map((id) => ({
      id,
      message_id: 'shared',
      conversation_id: id,
      'conversations.account_id': id,
      status: initial,
    })),
    broadcast_recipients: accounts.map((id) => ({
      id,
      whatsapp_message_id: 'shared',
      broadcast_id: id,
      'broadcasts.account_id': id,
      status: initial,
    })),
  };
  from.mockImplementation((name: string) => {
    let rows = tables[name];
    let patch: Record<string, string> | undefined;
    function result(single: boolean) {
      if (patch) rows.forEach((row) => Object.assign(row, patch));
      return {
        data: single ? (rows.length === 1 ? { ...rows[0] } : null) : rows,
        error: null,
      };
    }
    return {
      select() {
        return this;
      },
      eq(key: string, value: string) {
        rows = rows.filter((row) => row[key] === value);
        return this;
      },
      in(key: string, values: string[]) {
        rows = rows.filter((row) => values.includes(row[key]));
        return this;
      },
      update(value: Record<string, string>) {
        patch = value;
        return this;
      },
      maybeSingle() {
        return result(true);
      },
      then(resolve: (value: unknown) => void) {
        resolve(result(false));
      },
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
  await after.mock.calls[0][0]();
  return [tables.messages, tables.broadcast_recipients].map((rows) =>
    rows.map((row) => row.status)
  );
}

it('scopes shared Meta IDs and subscriber notifications to the receiving store', async () => {
  expect(await receive('B')).toEqual([
    ['sent', 'read'],
    ['sent', 'read'],
  ]);
  expect(dispatch).toHaveBeenCalledExactlyOnceWith(
    expect.anything(),
    'B',
    'message.status_updated',
    expect.objectContaining({ conversation_id: 'B' })
  );
});
it.each(['unknown', ''])('ignores unassigned numbers (%s)', async (phone) => {
  expect(await receive(phone)).toEqual([
    ['sent', 'sent'],
    ['sent', 'sent'],
  ]);
  expect(dispatch).not.toHaveBeenCalled();
});
it.each(['delivered', 'failed', 'read'])(
  'ignores late or duplicate %s after read',
  async (status) => {
    expect(await receive('A', status, 'read')).toEqual([
      ['read', 'read'],
      ['read', 'read'],
    ]);
    expect(dispatch).not.toHaveBeenCalled();
  }
);

it('dispatches the first sent receipt even when the saved message starts as sent', async () => {
  rpc.mockResolvedValueOnce({ data: 'B' }).mockResolvedValueOnce({ data: null });
  await receive('B', 'sent');
  await receive('B', 'sent');
  expect(rpc).toHaveBeenCalledWith('claim_whatsapp_sent', {
    p_account: 'B', p_meta: 'shared', p_received: true,
  });
  expect(dispatch).toHaveBeenCalledExactlyOnceWith(
    expect.anything(), 'B', 'message.status_updated',
    expect.objectContaining({ conversation_id: 'B', status: 'sent' })
  );
});
