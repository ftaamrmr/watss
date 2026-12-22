import { supabaseAdmin } from '@/lib/flows/admin-client';
import { dispatchWebhookEvent } from '@/lib/webhooks/deliver';

interface Receipt {
  status: string;
  timestamp: string;
}

// Reconcile both arrival orders using the same account-scoped transaction.
// A notification failure must never cause another send to Meta.
export async function reconcileWhatsAppStatus(
  accountId: string,
  metaId: string,
  receipt?: Receipt
) {
  if (!metaId || !accountId) return;
  if (
    receipt &&
    !['sent', 'delivered', 'read', 'failed'].includes(receipt.status)
  )
    return;
  try {
    const db = supabaseAdmin();
    const epoch = Number(receipt?.timestamp) * 1000;
    const { data, error } = await db.rpc('reconcile_whatsapp_status', {
      p_account: accountId,
      p_meta: metaId,
      p_status: receipt?.status ?? null,
      p_occurred_at:
        Number.isFinite(epoch) && epoch > 0 && epoch <= 8640000000000000
          ? new Date(epoch).toISOString()
          : null,
    });
    if (error) throw error;
    for (const row of data ?? []) {
      await dispatchWebhookEvent(db, accountId, 'message.status_updated', {
        whatsapp_message_id: metaId,
        conversation_id: row.conversation_id,
        status: row.status,
      });
    }
  } catch {
    console.error('[whatsapp] failed to reconcile message status');
  }
}

// Compatibility entry point for inbox, automation and flow senders.
export async function notifySent(
  accountId: string,
  metaId: string,
  received: boolean
) {
  await reconcileWhatsAppStatus(
    accountId,
    metaId,
    received ? { status: 'sent', timestamp: '' } : undefined
  );
}
