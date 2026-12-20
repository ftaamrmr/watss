import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { billingAdmin } from '@/lib/billing/admin-client'
import { fetchSallaPage, getSallaAccessToken } from '@/lib/salla/client'

export const maxDuration = 300

const ENTITIES = [
  { type: 'product', path: 'products', counter: 'synced_products' },
  { type: 'customer', path: 'customers', counter: 'synced_customers' },
  { type: 'order', path: 'orders', counter: 'synced_orders' },
  {
    type: 'abandoned_cart',
    path: 'carts/abandoned',
    counter: 'synced_abandoned_carts',
  },
] as const

export async function POST() {
  try {
    const account = await requireRole('admin')
    const db = billingAdmin()
    const { data: connection, error: connectionError } = await db
      .from('salla_connections')
      .select('merchant_id')
      .eq('account_id', account.accountId)
      .eq('status', 'connected')
      .maybeSingle()
    if (connectionError || !connection) {
      return NextResponse.json({ error: 'Salla is not connected' }, { status: 409 })
    }

    const { data: run, error: runError } = await db
      .from('salla_sync_runs')
      .insert({
        account_id: account.accountId,
        merchant_id: connection.merchant_id,
        status: 'running',
      })
      .select('id, started_at')
      .single()
    if (runError || !run) throw new Error('Could not start Salla synchronization')

    try {
      const accessToken = await getSallaAccessToken(account.accountId)
      const counts: Record<string, number> = {
        synced_products: 0,
        synced_customers: 0,
        synced_orders: 0,
        synced_abandoned_carts: 0,
      }

      for (const entity of ENTITIES) {
        let totalPages = 1
        for (let page = 1; page <= totalPages; page++) {
          const result = await fetchSallaPage(entity.path, accessToken, page)
          totalPages = result.totalPages
          const records = result.items.map((item) => {
            const externalId = item.id
            if (typeof externalId !== 'string' && typeof externalId !== 'number') {
              throw new Error(`Salla returned a ${entity.type} without an identifier`)
            }
            return {
              account_id: account.accountId,
              merchant_id: connection.merchant_id,
              entity_type: entity.type,
              external_id: String(externalId),
              data: item,
              source_updated_at: typeof item.updated_at === 'string' ? item.updated_at : null,
              deleted_at: null,
              synced_at: new Date().toISOString(),
            }
          })

          if (records.length) {
            const { error } = await db
              .from('salla_sync_records')
              .upsert(records, {
                onConflict: 'account_id,merchant_id,entity_type,external_id',
              })
            if (error) throw new Error(`Could not persist Salla ${entity.type} page`)
          }
          counts[entity.counter] += records.length
        }

        const { error: deletionError } = await db
          .from('salla_sync_records')
          .update({ deleted_at: new Date().toISOString() })
          .eq('account_id', account.accountId)
          .eq('merchant_id', connection.merchant_id)
          .eq('entity_type', entity.type)
          .is('deleted_at', null)
          .lt('synced_at', run.started_at)
        if (deletionError) throw new Error(`Could not reconcile deleted Salla ${entity.type} records`)
      }

      const finishedAt = new Date().toISOString()
      const { error: finishError } = await db
        .from('salla_sync_runs')
        .update({ ...counts, status: 'completed', finished_at: finishedAt })
        .eq('id', run.id)
        .eq('account_id', account.accountId)
      if (finishError) throw new Error('Could not finish Salla synchronization record')

      await db
        .from('salla_connections')
        .update({ last_sync_at: finishedAt, updated_at: finishedAt })
        .eq('account_id', account.accountId)
        .eq('merchant_id', connection.merchant_id)
      return NextResponse.json({ run_id: run.id, status: 'completed', ...counts })
    } catch (error) {
      await db
        .from('salla_sync_runs')
        .update({
          status: 'failed',
          error_message: error instanceof Error ? error.message.slice(0, 500) : 'Sync failed',
          finished_at: new Date().toISOString(),
        })
        .eq('id', run.id)
        .eq('account_id', account.accountId)
      throw error
    }
  } catch (error) {
    return toErrorResponse(error)
  }
}
