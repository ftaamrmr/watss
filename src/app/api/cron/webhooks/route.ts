import { timingSafeEqual } from 'node:crypto';
import { billingAdmin } from '@/lib/billing/admin-client';
import { drainWebhookJobs } from '@/lib/webhooks/deliver';

export async function POST(request: Request) {
  const secret = process.env.WEBHOOK_CRON_SECRET;
  if (!secret)
    return Response.json({ error: 'Worker not configured' }, { status: 503 });
  const expected = Buffer.from(secret);
  const supplied = Buffer.from(request.headers.get('x-cron-secret') ?? '');
  if (
    expected.length !== supplied.length ||
    !timingSafeEqual(expected, supplied)
  )
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    return Response.json(await drainWebhookJobs(billingAdmin()));
  } catch {
    return Response.json({ error: 'Delivery worker failed' }, { status: 500 });
  }
}
