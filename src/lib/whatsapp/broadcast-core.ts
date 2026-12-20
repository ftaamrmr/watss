// ============================================================
// Public-API broadcast core.
//
// Validate and persist broadcasts, then deliver recipients through the
// durable database queue. Delivery is independent of the HTTP request.
//
// Recipient rows carry `whatsapp_message_id`, so the inbound webhook's
// status handler (which matches on that column) updates delivered/read
// for API broadcasts exactly as it does for dashboard ones.
// ============================================================

import type { SupabaseClient } from '@supabase/supabase-js';

import { sanitizePhoneForMeta, isValidE164 } from '@/lib/whatsapp/phone-utils';
import { isMessageTemplate } from '@/lib/whatsapp/template-row-guard';
import { findOrCreateContact } from '@/lib/api/v1/contacts';
import { assertWriteAccess } from '@/lib/entitlements';
import { reserveBroadcastUsage } from '@/lib/usage';
import { billingAdmin } from '@/lib/billing/admin-client';
import type { SendTimeParams } from '@/lib/whatsapp/template-send-builder';

/** Thrown by createBroadcast on a caller-visible failure; route maps it. */
export class BroadcastError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = 'BroadcastError';
    this.code = code;
    this.status = status;
  }
}

export interface BroadcastRecipientInput {
  /** E.164 phone. */
  to: string;
  /** Positional body params for the template ({{1}}, {{2}}…). */
  params?: string[];
  /** Per-send header/button values supported by the selected template. */
  messageParams?: SendTimeParams;
}

export interface CreateBroadcastParams {
  name?: string | null;
  templateName: string;
  templateLanguage?: string | null;
  scheduledAt?: string | null;
  recipients: BroadcastRecipientInput[];
}

interface PlannedRecipient {
  recipientRowId: string;
  phone: string;
  params: string[];
  messageParams?: SendTimeParams;
}

export interface BroadcastPlan {
  broadcastId: string;
  planned: PlannedRecipient[];
  scheduledAt: string;
  /** Phones rejected up front (invalid E.164) — counted as failed. */
  rejected: number;
}

const MAX_RECIPIENTS = 1000;

/**
 * Validate + persist a broadcast, resolving each recipient to a
 * contact and enqueue durable delivery jobs. Throws
 * {@link BroadcastError} on bad input / missing config / a malformed
 * template / a DB failure — nothing is sent in this phase.
 */
export async function createBroadcast(
  db: SupabaseClient,
  accountId: string,
  auditUserId: string,
  params: CreateBroadcastParams
): Promise<BroadcastPlan> {
  const { name, templateName, recipients } = params;
  const templateLanguage = params.templateLanguage || 'en_US';

  if (!templateName) {
    throw new BroadcastError('bad_request', "'template_name' is required", 400);
  }
  if (!Array.isArray(recipients) || recipients.length === 0) {
    throw new BroadcastError(
      'bad_request',
      "'recipients' must be a non-empty array of { to, params? }",
      400
    );
  }
  if (recipients.length > MAX_RECIPIENTS) {
    throw new BroadcastError(
      'bad_request',
      `A broadcast is capped at ${MAX_RECIPIENTS} recipients per request; split larger sends`,
      400
    );
  }

  // Fail fast when the tenant has not configured WhatsApp.
  const { data: config, error: configError } = await db
    .from('whatsapp_config')
    .select('account_id')
    .eq('account_id', accountId)
    .single();
  if (configError || !config) {
    throw new BroadcastError(
      'whatsapp_not_configured',
      'WhatsApp not configured. Please set up your WhatsApp integration first.',
      400
    );
  }
  // Template row (once) for header/button components; guard a
  // malformed local row rather than N identical opaque failures.
  const { data: rawTemplateRow } = await db
    .from('message_templates')
    .select('*')
    .eq('account_id', accountId)
    .eq('name', templateName)
    .eq('language', templateLanguage)
    .maybeSingle();
  if (!rawTemplateRow || !isMessageTemplate(rawTemplateRow)) {
    throw new BroadcastError(
      'template_malformed',
      'An approved template must be synced from Meta before broadcasting.',
      400
    );
  }
  if (
    rawTemplateRow.status !== 'APPROVED' ||
    rawTemplateRow.category !== 'Marketing'
  ) {
    throw new BroadcastError(
      'template_not_approved',
      'Broadcasts require an approved marketing template.',
      400
    );
  }
  // Resolve each recipient to a contact. Invalid phones are dropped
  // (counted as rejected) rather than aborting the whole broadcast.
  const resolved: {
    contactId: string;
    phone: string;
    params: string[];
    messageParams?: SendTimeParams;
  }[] = [];
  let rejected = 0;
  for (const r of recipients) {
    const sanitized = sanitizePhoneForMeta(
      typeof r.to === 'string' ? r.to : ''
    );
    if (!isValidE164(sanitized)) {
      rejected++;
      continue;
    }
    const { id } = await findOrCreateContact(db, accountId, auditUserId, {
      phone: sanitized,
    });
    resolved.push({
      contactId: id,
      phone: sanitized,
      params: Array.isArray(r.params)
        ? r.params.filter((p): p is string => typeof p === 'string')
        : [],
      messageParams: r.messageParams,
    });
  }

  // Collapse recipients that resolved to the SAME contact (the caller
  // listed a phone twice, or two numbers fuzzy-matched to one contact).
  // Keep the first occurrence so the contact is messaged once and its
  // params aren't silently overwritten by a later duplicate — and so
  // the row↔params pairing below (keyed by contact_id) is unambiguous.
  const seenContact = new Set<string>();
  const distinct = resolved.filter((r) => {
    if (seenContact.has(r.contactId)) return false;
    seenContact.add(r.contactId);
    return true;
  });

  let rejectedForConsent = 0;
  const { data: contactConsent, error: consentError } = await db
    .from('contacts')
    .select('id, whatsapp_marketing_consent_at, whatsapp_opted_out_at')
    .eq('account_id', accountId)
    .in(
      'id',
      distinct.map((r) => r.contactId)
    );
  if (consentError) {
    throw new BroadcastError(
      'internal',
      'Could not verify marketing consent',
      500
    );
  }
  const consentById = new Map(
    (contactConsent ?? []).map((row) => [row.id as string, row])
  );
  const deduped = distinct.filter((recipient) => {
    const contact = consentById.get(recipient.contactId);
    const allowed =
      !!contact?.whatsapp_marketing_consent_at &&
      !contact.whatsapp_opted_out_at;
    if (!allowed) rejectedForConsent++;
    return allowed;
  });

  if (deduped.length === 0) {
    throw new BroadcastError(
      'bad_request',
      'No recipients had a valid E.164 phone number',
      400
    );
  }

  const scheduledAt = params.scheduledAt
    ? new Date(params.scheduledAt)
    : new Date();
  if (!Number.isFinite(scheduledAt.getTime())) {
    throw new BroadcastError(
      'bad_request',
      "'scheduled_at' must be a valid ISO date",
      400
    );
  }

  await assertWriteAccess(accountId, db);
  await reserveBroadcastUsage(accountId, deduped.length);

  // Persist the broadcast + its recipients. The count columns
  // (sent/delivered/read/replied/failed) are owned by the DB aggregate
  // trigger (migrations 003/005) and derived purely from
  // broadcast_recipients rows — we deliberately do NOT seed them here
  // (a manual value would be clobbered by the trigger on the first
  // recipient change). `rejected` phones have no recipient row, so they
  // are reported to the caller in the POST response, not in these
  // persisted counts.
  const { data: broadcast, error: bErr } = await db
    .from('broadcasts')
    .insert({
      account_id: accountId,
      user_id: auditUserId,
      name: name || `API broadcast (${templateName})`,
      template_name: templateName,
      template_language: templateLanguage,
      status: scheduledAt.getTime() > Date.now() ? 'scheduled' : 'sending',
      scheduled_at: scheduledAt.toISOString(),
      total_recipients: deduped.length,
    })
    .select('id')
    .single();
  if (bErr || !broadcast) {
    console.error('[broadcast-core] create broadcast error:', bErr);
    throw new BroadcastError('internal', 'Failed to create broadcast', 500);
  }

  const { data: recipientRows, error: rErr } = await db
    .from('broadcast_recipients')
    .insert(
      deduped.map((r) => ({
        broadcast_id: broadcast.id,
        account_id: accountId,
        contact_id: r.contactId,
        status: 'pending' as const,
        template_params: r.params,
        template_message_params: r.messageParams ?? null,
      }))
    )
    .select('id, contact_id');
  if (rErr || !recipientRows) {
    console.error('[broadcast-core] create recipients error:', rErr);
    throw new BroadcastError('internal', 'Failed to create broadcast', 500);
  }

  // Pair each inserted recipient row back to its phone/params by
  // contact_id — unambiguous now that duplicates are collapsed.
  const byContact = new Map(deduped.map((r) => [r.contactId, r]));
  const planned: PlannedRecipient[] = recipientRows.map((row) => {
    const r = byContact.get(row.contact_id as string)!;
    return {
      recipientRowId: row.id as string,
      phone: r.phone,
      params: r.params,
      messageParams: r.messageParams,
    };
  });

  const { error: queueError } = await billingAdmin()
    .from('broadcast_delivery_jobs')
    .insert(
      planned.map((recipient) => ({
        account_id: accountId,
        broadcast_id: broadcast.id,
        recipient_id: recipient.recipientRowId,
        run_at: scheduledAt.toISOString(),
      }))
    );
  if (queueError) {
    await db
      .from('broadcasts')
      .update({ status: 'failed' })
      .eq('id', broadcast.id)
      .eq('account_id', accountId);
    console.error('[broadcast-core] queue insert error:', queueError.message);
    throw new BroadcastError(
      'internal',
      'Failed to queue broadcast delivery',
      500
    );
  }

  return {
    broadcastId: broadcast.id,
    planned,
    scheduledAt: scheduledAt.toISOString(),
    rejected: rejected + rejectedForConsent,
  };
}
