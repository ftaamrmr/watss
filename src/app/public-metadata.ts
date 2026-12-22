import type { Metadata } from 'next';
import { getLocale } from '@/i18n/server';
import { APP_NAME, APP_URL } from '@/lib/branding';

const copy = {
  '/': {
    ar: [
      'إدارة محادثات واتساب للمتاجر',
      'اجمع محادثات المتجر في صندوق مشترك، ووزّع الطلبات على فريقك، وتابع المبيعات من أول رسالة.',
    ],
    en: [
      'WhatsApp inbox for merchants',
      'Organize customer conversations, assign requests to your team and follow sales from the first message.',
    ],
  },
  '/pricing': {
    ar: [
      'الباقات والأسعار',
      'قارن حدود الرسائل وأعضاء الفريق والحملات في كل باقة واختر ما يناسب متجرك.',
    ],
    en: [
      'Plans and pricing',
      'Compare message, team and campaign limits to choose the right plan for your store.',
    ],
  },
  '/salla': {
    ar: [
      'ربط سلة التجريبي',
      'تعرّف على متطلبات مزامنة بيانات متجر سلة وحدود الربط التجريبي.',
    ],
    en: [
      'Salla pilot',
      'Explore the prerequisites and limitations of synchronizing your Salla store.',
    ],
  },
  '/help': {
    ar: [
      'مركز المساعدة',
      'تعرّف على إعداد حساب متجرك وربط واتساب وسلة وإدارة أعضاء الفريق.',
    ],
    en: [
      'Help center',
      'Set up your store account, connect WhatsApp and Salla, and invite teammates.',
    ],
  },
};

export const publicPaths = Object.keys(copy);

// Keep private workspace routes noindex. Never publish a request host as canonical.
export function publicOrigin(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    if (
      parsed.protocol === 'https:' &&
      !parsed.username &&
      !parsed.password &&
      parsed.pathname === '/' &&
      !parsed.search &&
      !parsed.hash &&
      !/(^|\.)(localhost|example\.(com|net|org))$/.test(parsed.hostname)
    ) {
      return parsed.origin;
    }
  } catch {
    return undefined;
  }
}

export const origin = publicOrigin(APP_URL);

export async function publicMetadata(
  path: keyof typeof copy
): Promise<Metadata> {
  const locale = await getLocale();
  const [title, description] = copy[path][locale];
  const url = origin ? origin + path : undefined;
  return {
    title,
    description,
    alternates: url ? { canonical: url } : undefined,
    robots: { index: Boolean(origin), follow: Boolean(origin) },
    openGraph: {
      title: title + ' — ' + APP_NAME,
      description,
      type: 'website',
      siteName: APP_NAME,
      url,
      locale: locale === 'ar' ? 'ar_SA' : 'en_US',
    },
  };
}
