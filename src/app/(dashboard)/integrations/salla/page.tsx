'use client'

import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Loader2, RefreshCw, Store } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/hooks/use-auth'
import { useT } from '@/i18n/provider'

interface SallaConnection {
  merchant_id: string
  store_name: string | null
  status: string
  granted_scopes: string[]
  connected_at: string
  last_sync_at: string | null
}

interface SyncRun {
  id: string
  status: string
  synced_products: number
  synced_customers: number
  synced_orders: number
  synced_shipments: number
  synced_abandoned_carts: number
  error_message: string | null
  started_at: string
}

export default function SallaIntegrationPage() {
  const { t, locale } = useT()
  const { accountRole } = useAuth()
  const searchParams = useSearchParams()
  const [connection, setConnection] = useState<SallaConnection | null>(null)
  const [runs, setRuns] = useState<SyncRun[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/integrations/salla')
      if (!response.ok) throw new Error('status')
      const data = await response.json()
      setConnection(data.connection ?? null)
      setRuns(data.syncRuns ?? [])
    } catch {
      setNotice(t('integrations_salla.021'))
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const outcome = searchParams.get('connection')
    if (!outcome) return
    const key: Record<string, string> = {
      authorization_denied: 'integrations_salla.022',
      invalid_callback: 'integrations_salla.023',
      invalid_state: 'integrations_salla.023',
      merchant_already_connected: 'integrations_salla.025',
      connection_failed: 'integrations_salla.024',
    }
    if (outcome === 'connected') {
      setNotice(t('integrations_salla.005'))
      void load()
    } else {
      setNotice(t(key[outcome] ?? 'integrations_salla.024'))
    }
  }, [load, searchParams, t])

  async function connect() {
    setBusy(true)
    setNotice('')
    try {
      const response = await fetch('/api/integrations/salla/connect', { method: 'POST' })
      const data = await response.json()
      if (!response.ok || typeof data.authorizationUrl !== 'string') {
        throw new Error('connect')
      }
      window.location.assign(data.authorizationUrl)
    } catch {
      setNotice(t('integrations_salla.024'))
      setBusy(false)
    }
  }

  async function synchronize() {
    setBusy(true)
    setNotice('')
    try {
      const response = await fetch('/api/integrations/salla/sync', { method: 'POST' })
      if (!response.ok) throw new Error('sync')
      setNotice(t('integrations_salla.020'))
      await load()
    } catch {
      setNotice(t('integrations_salla.021'))
      await load()
    } finally {
      setBusy(false)
    }
  }

  const canManage = accountRole === 'owner' || accountRole === 'admin'
  const date = (value: string | null) =>
    value
      ? new Date(value).toLocaleString(locale === 'ar' ? 'ar-SA' : 'en-US')
      : '—'

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {t('integrations_salla.001')}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {t('integrations_salla.018')}
        </p>
      </header>

      <section className="rounded-xl border border-border bg-card p-5 sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Store className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-foreground">{t('integrations_salla.002')}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {connection?.store_name ?? t('integrations_salla.018')}
              </p>
            </div>
          </div>
          {loading ? (
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          ) : connection?.status === 'connected' ? (
            <Button onClick={synchronize} disabled={busy || !canManage}>
              {busy ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : <RefreshCw className="me-2 h-4 w-4" />}
              {t('integrations_salla.010')}
            </Button>
          ) : (
            <Button onClick={connect} disabled={busy || !canManage}>
              {busy && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
              {connection ? t('integrations_salla.004') : t('integrations_salla.003')}
            </Button>
          )}
        </div>

        {notice && (
          <p role="status" className="mt-4 rounded-lg bg-muted px-3 py-2 text-sm text-foreground">
            {notice}
          </p>
        )}

        {connection?.status === 'connected' ? (
          <div className="mt-6 grid gap-4 border-t border-border pt-5 sm:grid-cols-2">
            <div>
              <div className="text-xs text-muted-foreground">{t('integrations_salla.005')}</div>
              <div className="mt-1 text-sm font-medium text-foreground">{connection.store_name ?? t('integrations_salla.005')}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">{t('integrations_salla.007')}</div>
              <div className="mt-1 text-sm font-medium text-foreground" dir="ltr">{connection.merchant_id}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">{t('integrations_salla.008')}</div>
              <div className="mt-1 text-sm text-foreground">{connection.granted_scopes.join(', ')}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">{t('integrations_salla.011')}</div>
              <div className="mt-1 text-sm text-foreground">{date(connection.last_sync_at)}</div>
            </div>
          </div>
        ) : !loading ? (
          <div className="mt-5 border-t border-border pt-4 text-sm text-muted-foreground">
            {t('integrations_salla.006')}
          </div>
        ) : null}
      </section>

      {connection?.status === 'connected' && (
        <>
          <section className="rounded-xl border border-border bg-card p-5 sm:p-6">
            <h2 className="text-lg font-semibold text-foreground">{t('integrations_salla.009')}</h2>
            <p className="mt-2 text-sm text-muted-foreground">{t('integrations_salla.016')}</p>
            <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-foreground">
              {t('integrations_salla.017')}
            </p>
            <Button className="mt-4" variant="outline" onClick={synchronize} disabled={busy || !canManage}>
              {t('integrations_salla.019')}
            </Button>
          </section>

          <section className="rounded-xl border border-border bg-card p-5 sm:p-6">
            <h2 className="text-lg font-semibold text-foreground">{t('integrations_salla.012')}</h2>
            {runs.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">{t('integrations_salla.026')}</p>
            ) : (
              <div className="mt-4 divide-y divide-border">
                {runs.map((run) => (
                  <div key={run.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="text-sm text-foreground">
                      <span className="font-medium">{run.status}</span>
                      <span className="ms-2 text-muted-foreground">{date(run.started_at)}</span>
                    </div>
                    <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
                      <span>{t('integrations_salla.013')}: {run.synced_products}</span>
                      <span>{t('integrations_salla.014')}: {run.synced_customers}</span>
                      <span>{t('integrations_salla.015')}: {run.synced_orders}</span>
                      <span>{t('integrations_salla.028')}: {run.synced_shipments}</span>
                      <span>{t('integrations_salla.027')}: {run.synced_abandoned_carts}</span>
                    </div>
                    {run.status === 'failed' && canManage && (
                      <div className="text-sm text-destructive">
                        {run.error_message && <p>{run.error_message}</p>}
                        <Button variant="outline" onClick={synchronize} disabled={busy}>
                          {t('integrations_salla.029')}
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}
