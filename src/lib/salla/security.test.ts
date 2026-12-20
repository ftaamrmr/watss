import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { sallaWebhookEventHash, verifySallaWebhookSignature } from './security'

const SECRET = 'synthetic-salla-webhook-secret'

function sign(body: string) {
  return createHmac('sha256', SECRET).update(body).digest('hex')
}

describe('Salla webhook verification', () => {
  it('accepts a matching raw-body HMAC and rejects tampering', () => {
    const body = '{"event":"product.updated","data":{"id":1}}'
    expect(verifySallaWebhookSignature(body, sign(body), SECRET)).toBe(true)
    expect(verifySallaWebhookSignature(`${body} `, sign(body), SECRET)).toBe(false)
  })

  it('fails closed for missing secrets, missing signatures and malformed signatures', () => {
    expect(verifySallaWebhookSignature('{}', null, SECRET)).toBe(false)
    expect(verifySallaWebhookSignature('{}', 'not-a-signature', SECRET)).toBe(false)
    expect(verifySallaWebhookSignature('{}', sign('{}'), undefined)).toBe(false)
  })

  it('produces stable duplicate keys scoped by merchant and event', () => {
    const hash = sallaWebhookEventHash('product.updated', '123', '{}')
    expect(sallaWebhookEventHash('product.updated', '123', '{}')).toBe(hash)
    expect(sallaWebhookEventHash('product.updated', '456', '{}')).not.toBe(hash)
    expect(sallaWebhookEventHash('order.updated', '123', '{}')).not.toBe(hash)
  })
})
