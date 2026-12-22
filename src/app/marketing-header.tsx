import Link from 'next/link';
import { LanguageSwitcher } from '@/components/layout/language-switcher';
import { APP_NAME } from '@/lib/branding';

export function MarketingHeader({ ar }: { ar: boolean }) {
  return (
    <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 border-b px-5 py-5">
      <Link
        href="/"
        className="inline-flex items-center gap-2 text-lg font-bold"
      >
        <svg aria-hidden="true" width="36" height="36" viewBox="0 0 40 40">
          <path
            fill="#7441e9"
            d="M4 13Q4 3 14 3h12q11 0 11 11v10q0 10-10 10H16L4 39Z"
          />
          <path
            d="m10 14 4 11 6-10 5 10 5-13"
            fill="none"
            stroke="white"
            strokeWidth="3.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="30" cy="12" r="3" fill="#81f2c3" />
        </svg>
        <bdi>{APP_NAME}</bdi>
      </Link>
      <nav className="order-3 flex w-full justify-center gap-6 text-sm md:order-none md:w-auto">
        <Link className="hover:underline" href="/#features">
          {ar ? 'المميزات' : 'Features'}
        </Link>
        <Link className="hover:underline" href="/pricing">
          {ar ? 'الأسعار' : 'Pricing'}
        </Link>
        <Link className="hover:underline" href="/help">
          {ar ? 'المساعدة' : 'Help'}
        </Link>
      </nav>
      <div className="flex items-center gap-1 sm:gap-3">
        <LanguageSwitcher />
        <Link
          className="hover:bg-muted rounded-full border px-3 py-2 text-xs font-semibold"
          href="/login"
        >
          {ar ? 'تسجيل الدخول' : 'Sign in'}
        </Link>
      </div>
    </header>
  );
}
