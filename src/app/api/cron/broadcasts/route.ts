import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { processBroadcastDeliveryJobs } from '@/lib/whatsapp/broadcast-worker'

function isAuthorized(request: Request): boolean {
  const expected = process.env.BROADCAST_CRON_SECRET
  if (!expected) return false
  const supplied = Buffer.from(request.headers.get('x-cron-secret') ?? '')
  const configured = Buffer.from(expected)
  return supplied.length === configured.length && timingSafeEqual(supplied, configured)
}

export async function GET(request: Request) {
  if (!process.env.BROADCAST_CRON_SECRET) {
    return NextResponse.json({ error: 'Broadcast worker is not configured' }, { status: 503 })
  }
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const result = await processBroadcastDeliveryJobs()
    return NextResponse.json(result)
  } catch (error) {
    console.error('[broadcast-worker] batch failed:', error)
    return NextResponse.json({ error: 'Broadcast queue processing failed' }, { status: 500 })
  }
}
