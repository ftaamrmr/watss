import { describe, expect, it } from 'vitest'
import { classifyMarketingConsentKeyword } from './marketing-consent'

describe('classifyMarketingConsentKeyword', () => {
  it.each(['STOP', 'Stop!', ' unsubscribe ', 'إلغاء', 'توقف'])(
    'classifies %s as opt-out',
    (value) => expect(classifyMarketingConsentKeyword(value)).toBe('opt_out'),
  )

  it.each(['START', 'Subscribe', 'ابدأ', 'اشتراك'])(
    'classifies %s as opt-in',
    (value) => expect(classifyMarketingConsentKeyword(value)).toBe('opt_in'),
  )

  it.each(['please stop the order', 'nonstop', '', null])(
    'does not infer consent from %s',
    (value) => expect(classifyMarketingConsentKeyword(value)).toBeNull(),
  )
})
