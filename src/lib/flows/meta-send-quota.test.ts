import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const chain = {
    select: vi.fn(),
    eq: vi.fn(),
    maybeSingle: vi.fn(),
    single: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    then: (resolve: (value: { error: null }) => void) => resolve({ error: null }),
  }
  chain.select.mockReturnValue(chain)
  chain.eq.mockReturnValue(chain)
  chain.insert.mockResolvedValue({ error: null })
  chain.update.mockReturnValue(chain)
  chain.maybeSingle.mockResolvedValue({ data: { id: 'contact', phone: '+966500000001' }, error: null })
  chain.single.mockResolvedValue({ data: { phone_number_id: 'number', access_token: 'encrypted' }, error: null })
  return {
    db: { from: vi.fn(() => chain) },
    assertWriteAccess: vi.fn(),
    meterUsage: vi.fn(),
    send: vi.fn(),
  }
})

vi.mock('@/lib/flows/admin-client', () => ({ supabaseAdmin: () => mocks.db }))
vi.mock('@/lib/automations/admin-client', () => ({ supabaseAdmin: () => mocks.db }))
vi.mock('@/lib/entitlements', () => ({ assertWriteAccess: mocks.assertWriteAccess }))
vi.mock('@/lib/usage', () => ({ meterUsage: mocks.meterUsage }))
vi.mock('@/lib/whatsapp/encryption', () => ({ decrypt: () => 'test-token' }))
vi.mock('@/lib/whatsapp/meta-api', () => ({
  sendTextMessage: mocks.send,
  sendTemplateMessage: mocks.send,
  sendMediaMessage: mocks.send,
  sendInteractiveButtons: mocks.send,
  sendInteractiveList: mocks.send,
}))

import * as flows from './meta-send'
import * as automations from '@/lib/automations/meta-send'

const args = {
  accountId: 'account-1',
  userId: 'user-1',
  conversationId: 'conversation-1',
  contactId: 'contact-1',
}

const senders = [
  ['flow text / AI', () => flows.engineSendText({ ...args, text: 'hello' })],
  ['flow media', () => flows.engineSendMedia({ ...args, kind: 'image', link: 'https://example.test/a' })],
  ['flow buttons', () => flows.engineSendInteractiveButtons({ ...args, bodyText: 'hello', buttons: [] })],
  ['flow list', () => flows.engineSendInteractiveList({ ...args, bodyText: 'hello', buttonLabel: 'open', sections: [] })],
  ['automation text', () => automations.engineSendText({ ...args, text: 'hello' })],
  ['automation template', () => automations.engineSendTemplate({ ...args, templateName: 'test' })],
] as const

beforeEach(() => {
  mocks.assertWriteAccess.mockReset().mockResolvedValue({})
  mocks.meterUsage.mockReset().mockResolvedValue({ allowed: true })
  mocks.send.mockReset().mockResolvedValue({ messageId: 'wamid.test' })
})

describe.each(senders)('%s message quota', (_name, send) => {
  it('checks the subscription and meters once before sending', async () => {
    await send()
    expect(mocks.assertWriteAccess).toHaveBeenCalledWith(args.accountId, mocks.db)
    expect(mocks.meterUsage).toHaveBeenCalledOnce()
    expect(mocks.meterUsage).toHaveBeenCalledWith(args.accountId, 'messages', 1, mocks.db)
    expect(mocks.meterUsage.mock.invocationCallOrder[0]).toBeLessThan(mocks.send.mock.invocationCallOrder[0])
    expect(mocks.send).toHaveBeenCalledOnce()
  })

  it('does not send or meter when the subscription is inactive', async () => {
    mocks.assertWriteAccess.mockRejectedValueOnce(new Error('inactive'))
    await expect(send()).rejects.toThrow('inactive')
    expect(mocks.meterUsage).not.toHaveBeenCalled()
    expect(mocks.send).not.toHaveBeenCalled()
  })

  it('does not send when the message quota is exhausted', async () => {
    mocks.meterUsage.mockRejectedValueOnce(new Error('quota exceeded'))
    await expect(send()).rejects.toThrow('quota exceeded')
    expect(mocks.send).not.toHaveBeenCalled()
  })
})
