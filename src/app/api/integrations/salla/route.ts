import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { billingAdmin } from '@/lib/billing/admin-client'

export async function GET() {
  try {
    const account = await requireRole('viewer')
    const db = billingAdmin()
    const [{ data: connection, error }, { data: runs, error: runsError }] = await Promise.all([
      db
        .from('salla_connections')
        .select('merchant_id, store_name, status, granted_scopes, connected_at, last_sync_at, token_expires_at')
        .eq('account_id', account.accountId)
        .maybeSingle(),
      db
        .from('salla_sync_runs')
        .select('id, status, synced_products, synced_customers, synced_orders, synced_shipments, synced_abandoned_carts, error_message, started_at, finished_at')
        .eq('account_id', account.accountId)
        .order('started_at', { ascending: false })
        .limit(10),
    ])
    if (error || runsError) throw new Error('Could not load Salla integration status')
    return NextResponse.json({ connection: connection ?? null, syncRuns: runs ?? [] })
  } catch (error) {
    return toErrorResponse(error)
  }
}
