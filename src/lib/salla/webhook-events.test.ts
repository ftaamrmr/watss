import { describe, expect, it } from 'vitest'
import { sallaSyncEntityFromWebhook } from './webhook-events'

describe('Salla sync webhook entity mapping', () => {
  it('maps the documented abandoned cart event to the cart entity', () => {
    expect(sallaSyncEntityFromWebhook('abandoned.cart')).toBe('abandoned_cart')
    expect(sallaSyncEntityFromWebhook('abandoned.cart.status.changed')).toBe(
      'abandoned_cart'
    )
  })

  it('preserves supported product, customer and order event mapping', () => {
    expect(sallaSyncEntityFromWebhook('product.updated')).toBe('product')
    expect(sallaSyncEntityFromWebhook('customer.created')).toBe('customer')
    expect(sallaSyncEntityFromWebhook('order.updated')).toBe('order')
    expect(sallaSyncEntityFromWebhook('shipment.updated')).toBe('shipment')
  })

  it('ignores events that do not represent synchronized records', () => {
    expect(sallaSyncEntityFromWebhook('app.installed')).toBeNull()
    expect(sallaSyncEntityFromWebhook('')).toBeNull()
  })
})
