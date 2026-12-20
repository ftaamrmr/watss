export type SallaSyncEntity =
  | 'product'
  | 'customer'
  | 'order'
  | 'abandoned_cart'

export function sallaSyncEntityFromWebhook(
  eventType: string
): SallaSyncEntity | null {
  if (eventType === 'abandoned.cart' || eventType.startsWith('abandoned.cart.')) {
    return 'abandoned_cart'
  }
  const entity = eventType.split('.')[0]
  if (
    entity === 'product' ||
    entity === 'customer' ||
    entity === 'order'
  ) {
    return entity
  }
  return null
}
