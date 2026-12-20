import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

export function verifySallaWebhookSignature(
  rawBody: string,
  signature: string | null,
  secret = process.env.SALLA_WEBHOOK_SECRET,
): boolean {
  if (!secret || !signature || !/^[a-f\d]{64}$/i.test(signature)) return false
  const expected = createHmac('sha256', secret).update(rawBody, 'utf8').digest()
  const actual = Buffer.from(signature, 'hex')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

export function sallaWebhookEventHash(event: string, merchantId: string, rawBody: string): string {
  return createHash('sha256')
    .update(event)
    .update('\0')
    .update(merchantId)
    .update('\0')
    .update(rawBody)
    .digest('hex')
}
