import { reconcileWhatsAppStatus } from './status-notifications';
import { billingAdmin } from '@/lib/billing/admin-client';
import { assertWriteAccess } from '@/lib/entitlements';
import { decrypt } from '@/lib/whatsapp/encryption';
import { sendTemplateMessage } from '@/lib/whatsapp/meta-api';
import { isMessageTemplate } from '@/lib/whatsapp/template-row-guard';
import {
  isRecipientNotAllowedError,
  phoneVariants,
  sanitizePhoneForMeta,
  isValidE164,
} from '@/lib/whatsapp/phone-utils';
import type { MessageTemplate } from '@/types';
import type { SendTimeParams } from '@/lib/whatsapp/template-send-builder';

interface DeliveryJob {
  id: string;
  account_id: string;
  broadcast_id: string;
  recipient_id: string;
  attempts: number;
}

interface BroadcastRow {
  id: string;
  account_id: string;
  template_name: string;
  template_language: string;
}

interface RecipientRow {
  id: string;
  contact_id: string;
  template_params: string[] | null;
  template_message_params: SendTimeParams | null;
}

async function deliverJob(job: DeliveryJob): Promise<void> {
  const db = billingAdmin();
  await assertWriteAccess(job.account_id, db);
  const { data: broadcast, error: broadcastError } = await db
    .from('broadcasts')
    .select('id, account_id, template_name, template_language')
    .eq('id', job.broadcast_id)
    .eq('account_id', job.account_id)
    .maybeSingle();
  if (broadcastError || !broadcast)
    throw new Error('Broadcast not found for queued job');

  const { data: recipient, error: recipientError } = await db
    .from('broadcast_recipients')
    .select('id, contact_id, template_params, template_message_params')
    .eq('id', job.recipient_id)
    .eq('broadcast_id', job.broadcast_id)
    .maybeSingle();
  if (recipientError || !recipient)
    throw new Error('Recipient not found for queued job');

  const { data: contact, error: contactError } = await db
    .from('contacts')
    .select('id, phone, whatsapp_marketing_consent_at, whatsapp_opted_out_at')
    .eq('id', recipient.contact_id)
    .eq('account_id', job.account_id)
    .maybeSingle();
  if (contactError || !contact)
    throw new Error('Recipient contact not found in tenant');
  if (contact.whatsapp_opted_out_at || !contact.whatsapp_marketing_consent_at) {
    throw new PermanentDeliveryError(
      'Recipient has no active marketing consent'
    );
  }

  const phone = sanitizePhoneForMeta(contact.phone ?? '');
  if (!isValidE164(phone))
    throw new PermanentDeliveryError('Recipient phone is invalid');

  const { data: config, error: configError } = await db
    .from('whatsapp_config')
    .select('phone_number_id, access_token')
    .eq('account_id', job.account_id)
    .maybeSingle();
  if (configError || !config)
    throw new Error('WhatsApp is not configured for this tenant');

  const { data: rawTemplate, error: templateError } = await db
    .from('message_templates')
    .select('*')
    .eq('account_id', job.account_id)
    .eq('name', (broadcast as BroadcastRow).template_name)
    .eq('language', (broadcast as BroadcastRow).template_language)
    .maybeSingle();
  if (templateError) throw new Error('Failed to load WhatsApp template');
  if (!rawTemplate || !isMessageTemplate(rawTemplate)) {
    throw new PermanentDeliveryError('WhatsApp template data is malformed');
  }
  if (
    rawTemplate.status !== 'APPROVED' ||
    rawTemplate.category !== 'Marketing'
  ) {
    throw new PermanentDeliveryError(
      'WhatsApp template is not an approved marketing template'
    );
  }

  const accessToken = decrypt(config.access_token);
  let messageId: string | null = null;
  let lastError: unknown;
  for (const variant of phoneVariants(phone)) {
    try {
      const result = await sendTemplateMessage({
        phoneNumberId: config.phone_number_id,
        accessToken,
        to: variant,
        templateName: (broadcast as BroadcastRow).template_name,
        language: (broadcast as BroadcastRow).template_language,
        template: (rawTemplate as MessageTemplate | null) ?? undefined,
        params: Array.isArray((recipient as RecipientRow).template_params)
          ? (recipient as RecipientRow).template_params!
          : [],
        messageParams:
          (recipient as RecipientRow).template_message_params ?? undefined,
      });
      messageId = result.messageId;
      break;
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      if (!isRecipientNotAllowedError(message)) break;
    }
  }
  if (!messageId) {
    throw lastError instanceof Error
      ? lastError
      : new Error('Meta rejected the message');
  }

  const { error: updateError } = await db
    .from('broadcast_recipients')
    .update({
      status: 'sent',
      sent_at: new Date().toISOString(),
      whatsapp_message_id: messageId,
      error_message: null,
    })
    .eq('id', job.recipient_id)
    .eq('status', 'pending');
  if (updateError)
    throw new Error(
      `Failed to persist accepted Meta send: ${updateError.message}`
    );

  await reconcileWhatsAppStatus(job.account_id, messageId);

  const { data: completed, error: completeError } = await db.rpc(
    'complete_broadcast_delivery_job',
    { p_job_id: job.id }
  );
  if (completeError || completed !== true) {
    throw new Error('Failed to mark accepted message job complete');
  }
}

class PermanentDeliveryError extends Error {
  readonly permanent = true;
}

export async function processBroadcastDeliveryJobs(limit = 20): Promise<{
  claimed: number;
  completed: number;
  retried: number;
  dead: number;
}> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError('Queue batch size must be an integer from 1 to 100');
  }

  const db = billingAdmin();
  const { data, error } = await db.rpc('claim_broadcast_delivery_jobs', {
    p_limit: limit,
    p_lock_timeout_seconds: 300,
  });
  if (error) throw new Error(`Broadcast queue claim failed: ${error.message}`);
  const jobs = (data ?? []) as DeliveryJob[];
  const result = { claimed: jobs.length, completed: 0, retried: 0, dead: 0 };

  for (const job of jobs) {
    const { error: statusError } = await db
      .from('broadcasts')
      .update({ status: 'sending' })
      .eq('id', job.broadcast_id)
      .eq('account_id', job.account_id)
      .eq('status', 'scheduled');
    if (statusError)
      throw new Error(`Broadcast status update failed: ${statusError.message}`);

    try {
      await deliverJob(job);
      result.completed++;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unknown delivery error';
      const failure = await db.rpc('fail_broadcast_delivery_job', {
        p_job_id: job.id,
        p_error: message,
        p_permanent: error instanceof PermanentDeliveryError,
      });
      if (failure.error) {
        console.error(
          '[broadcast-worker] could not persist retry state',
          failure.error.message
        );
        continue;
      }

      if (failure.data === 'dead') result.dead++;
      else {
        result.retried++;
      }
    }
  }

  const broadcastIds = [...new Set(jobs.map((job) => job.broadcast_id))];
  for (const broadcastId of broadcastIds) {
    const { data: remaining, error: remainingError } = await db
      .from('broadcast_delivery_jobs')
      .select('id')
      .eq('broadcast_id', broadcastId)
      .in('status', ['queued', 'processing'])
      .limit(1);
    if (remainingError)
      throw new Error(
        `Broadcast queue status read failed: ${remainingError.message}`
      );
    if (remaining?.length) continue;

    const { data: broadcast, error: broadcastError } = await db
      .from('broadcasts')
      .select('sent_count')
      .eq('id', broadcastId)
      .maybeSingle();
    if (broadcastError || !broadcast) continue;
    await db
      .from('broadcasts')
      .update({ status: broadcast.sent_count > 0 ? 'sent' : 'failed' })
      .eq('id', broadcastId)
      .eq('status', 'sending');
  }
  return result;
}
