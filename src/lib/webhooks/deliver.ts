import type { SupabaseClient } from '@supabase/supabase-js';
import { decrypt } from '@/lib/whatsapp/encryption';
import { buildSignatureHeader } from './sign';
import { isDeliverableUrl } from './ssrf';
import type { WebhookEvent } from './events';

export const DELIVERY_TIMEOUT_MS = 5000;

interface Job {
  job_id: string;
  token: string;
  id: string;
  url: string;
  secret: string;
  payload: {
    id: string;
    event: WebhookEvent;
    account_id: string;
    data: unknown;
  };
}

async function send(job: Job) {
  try {
    if (new URL(job.url).protocol !== "https:") return false;
    if (!(await isDeliverableUrl(job.url))) return false;
    const body = JSON.stringify(job.payload);
    const response = await fetch(job.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Wacrm-Event': job.payload.event,
        'X-Wacrm-Webhook-Id': job.id,
        'X-Wacrm-Signature': buildSignatureHeader(
          body,
          decrypt(job.secret),
          Math.floor(Date.now() / 1000)
        ),
      },
      body,
      redirect: 'manual',
      signal: AbortSignal.timeout(DELIVERY_TIMEOUT_MS),
    });
    await response.body?.cancel().catch(() => undefined);
    return response.ok;
  } catch {
    return false;
  }
}

// Migration 053 inserts one durable job per subscribed destination. Both
// immediate dispatch and scheduled retries must acquire the same lease.
export async function drainWebhookJobs(
  db: SupabaseClient,
  scope?: { accountId: string; event: WebhookEvent; data: unknown }
) {
  const { data, error } = await db.rpc('claim_webhook_jobs', {
    p_account: scope?.accountId ?? null,
    p_event: scope?.event ?? null,
    p_data: scope?.data ?? null,
  });
  if (error) throw new Error('Webhook claim failed');
  const jobs = (data ?? []) as Job[];
  const results = await Promise.allSettled(
    jobs.map(async (job) => {
      const ok = await send(job);
      const result = await db.rpc('finish_webhook_job', {
        p_job: job.job_id,
        p_token: job.token,
        p_ok: ok,
      });
      if (result.error || result.data !== true)
        throw new Error('Webhook lease lost');
      return ok;
    })
  );
  if (results.some((r) => r.status === 'rejected'))
    throw new Error('Webhook acknowledgement failed');
  const delivered = results.filter(
    (r) => r.status === 'fulfilled' && r.value
  ).length;
  return { attempted: jobs.length, delivered, failed: jobs.length - delivered };
}

export async function dispatchWebhookEvent(
  db: SupabaseClient,
  accountId: string,
  event: WebhookEvent,
  data: unknown
): Promise<void> {
  if (!accountId) return;
  try {
    await drainWebhookJobs(db, { accountId, event, data });
  } catch {
    // The scheduler can reclaim expired leases. Never resend the WhatsApp message.
    console.error('[webhooks] immediate delivery incomplete');
  }
}
