export type MarketingConsentKeyword = 'opt_in' | 'opt_out' | null

const OPT_OUT = new Set([
  'stop',
  'stopall',
  'unsubscribe',
  'cancel',
  'end',
  'quit',
  'إيقاف',
  'توقف',
  'الغاء',
  'إلغاء',
])

const OPT_IN = new Set([
  'start',
  'unstop',
  'subscribe',
  'ابدأ',
  'ابدا',
  'اشتراك',
])

export function classifyMarketingConsentKeyword(text: string | null | undefined): MarketingConsentKeyword {
  if (!text) return null
  const normalized = text
    .normalize('NFKC')
    .trim()
    .toLocaleLowerCase()
    .replace(/[\p{P}\p{S}]/gu, '')
    .replace(/\s+/gu, '')
  if (OPT_OUT.has(normalized)) return 'opt_out'
  if (OPT_IN.has(normalized)) return 'opt_in'
  return null
}
