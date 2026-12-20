import { randomBytes, createHash } from 'node:crypto'
import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { billingAdmin } from '@/lib/billing/admin-client'

const REQUIRED_SCOPES = [
  'offline_access',
  'products.read',
  'customers.read',
  'orders.read',
  'carts.read',
  'shipping.read',
]

export async function POST() {
  try {
    const account = await requireRole('admin')
    const clientId = process.env.SALLA_CLIENT_ID
    const appUrl = process.env.APP_URL?.replace(/\/+$/, '')
    const scopes = (process.env.SALLA_OAUTH_SCOPES ?? '')
      .split(/[,\s]+/)
      .map((scope) => scope.trim())
      .filter(Boolean)

    if (!clientId || !process.env.SALLA_CLIENT_SECRET || !appUrl) {
      return NextResponse.json({ error: 'Salla integration is not configured' }, { status: 503 })
    }
    if (REQUIRED_SCOPES.some((scope) => !scopes.includes(scope))) {
      return NextResponse.json(
        { error: 'Configure offline_access, products.read, customers.read, orders.read, carts.read and shipping.read in the Salla Partner Portal and SALLA_OAUTH_SCOPES.' },
        { status: 503 },
      )
    }

    const state = randomBytes(32).toString('base64url')
    const stateHash = createHash('sha256').update(state).digest('hex')
    const { error } = await billingAdmin().from('salla_oauth_states').insert({
      state_hash: stateHash,
      account_id: account.accountId,
      created_by: account.userId,
      expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
    })
    if (error) throw new Error('Could not create Salla authorization state')

    const authorization = new URL('https://accounts.salla.sa/oauth2/auth')
    authorization.searchParams.set('client_id', clientId)
    authorization.searchParams.set('response_type', 'code')
    authorization.searchParams.set('redirect_uri', `${appUrl}/api/integrations/salla/callback`)
    authorization.searchParams.set('scope', scopes.join(' '))
    authorization.searchParams.set('state', state)
    return NextResponse.json({ authorizationUrl: authorization.toString() })
  } catch (error) {
    return toErrorResponse(error)
  }
}
