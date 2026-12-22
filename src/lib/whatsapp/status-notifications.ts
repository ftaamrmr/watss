import { supabaseAdmin } from '@/lib/flows/admin-client'
import { dispatchWebhookEvent } from '@/lib/webhooks/deliver'

// Called after the message commits and when a signed Meta receipt arrives.
// A notification failure must never cause another WhatsApp send.
export async function notifySent(accountId: string, metaId: string, received: boolean) {
  try {
    const db = supabaseAdmin()
    const { data, error } = await db.rpc('claim_whatsapp_sent', {
      p_account: accountId, p_meta: metaId, p_received: received,
    })
    if (error) throw error
    if (data) {
      await dispatchWebhookEvent(db, accountId, 'message.status_updated', {
        whatsapp_message_id: metaId, conversation_id: data, status: 'sent',
      })
    }
  } catch {
    console.error('[whatsapp] failed to process sent notification')
  }
}
