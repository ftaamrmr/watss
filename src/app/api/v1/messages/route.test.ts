import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PlanLimitError } from '@/lib/entitlements'

const mocks = vi.hoisted(() => ({
  requireApiKey: vi.fn(),
  resolveConversationByPhone: vi.fn(),
  meterUsage: vi.fn(),
  sendMessageToConversation: vi.fn(),
}))

vi.mock('@/lib/auth/api-context', () => ({ requireApiKey: mocks.requireApiKey }))
vi.mock('@/lib/whatsapp/resolve-conversation', () => ({
  resolveConversationByPhone: mocks.resolveConversationByPhone,
}))
vi.mock('@/lib/usage', () => ({ meterUsage: mocks.meterUsage }))
vi.mock('@/lib/whatsapp/send-message', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/whatsapp/send-message')>()
  return { ...actual, sendMessageToConversation: mocks.sendMessageToConversation }
})

import { POST } from './route'

const db = {}
function request() {
  return new Request('https://example.test/api/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ to: '+966500000001', text: 'hello' }),
  })
}

beforeEach(() => {
  mocks.requireApiKey.mockResolvedValue({ accountId: 'account-1', supabase: db })
  mocks.resolveConversationByPhone.mockResolvedValue({
    conversationId: 'conversation-1', contactId: 'contact-1', contactCreated: false,
  })
  mocks.meterUsage.mockReset().mockResolvedValue({ allowed: true })
  mocks.sendMessageToConversation.mockReset().mockResolvedValue({
    messageId: 'message-1', whatsappMessageId: 'wamid.test',
  })
})

describe('public API message quota', () => {
  it('meters the account before sending', async () => {
    const response = await POST(request())
    expect(response.status).toBe(201)
    expect(mocks.meterUsage).toHaveBeenCalledWith('account-1', 'messages', 1, db)
    expect(mocks.meterUsage.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.sendMessageToConversation.mock.invocationCallOrder[0],
    )
  })

  it('returns a quota error without sending when exhausted', async () => {
    mocks.meterUsage.mockRejectedValueOnce(new PlanLimitError('monthly_messages', 10, 10))
    const response = await POST(request())
    expect(response.status).toBe(402)
    expect(await response.json()).toMatchObject({ error: { code: 'quota_exceeded' } })
    expect(mocks.sendMessageToConversation).not.toHaveBeenCalled()
  })
})
