import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  ArrowUpRight,
  CheckCheck,
  Inbox,
  Workflow,
  ShoppingBag,
  MessageSquareText,
} from 'lucide-react';
import { getLocale } from '@/i18n/server';
import { MarketingHeader } from './marketing-header';
import { publicMetadata } from './public-metadata';

import { createClient } from '@/lib/supabase/server';
import { APP_NAME } from '@/lib/branding';

export const generateMetadata = () => publicMetadata('/');
export const dynamic = 'force-dynamic';

export default async function RootPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) {
    // First-run users (workspace profile never completed) go through
    // onboarding; everyone else lands on the dashboard.
    const { data: profile } = await supabase
      .from('profiles')
      .select('account_id')
      .eq('user_id', user.id)
      .maybeSingle();
    if (profile?.account_id) {
      const { data: account } = await supabase
        .from('accounts')
        .select('country')
        .eq('id', profile.account_id)
        .maybeSingle();
      if (account && account.country === null) redirect('/onboarding');
    }
    redirect('/dashboard');
  }

  const ar = (await getLocale()) === 'ar';
  const features = [
    {
      Icon: Inbox,
      title: ar ? 'صندوق وارد مشترك' : 'Shared inbox',
      text: ar
        ? 'عيّن مسؤولًا لكل محادثة، وأضف ملاحظة داخلية حتى يعرف زميلك أين توقفت.'
        : 'Assign each chat to a teammate and leave private notes so the next reply picks up where you left off.',
    },
    {
      Icon: Workflow,
      title: ar ? 'أتمتة المحادثات' : 'Message workflows',
      text: ar
        ? 'اختر كلمة تفتح مسارًا للرد، وحدّد متى تتولى خدمة العملاء المحادثة.'
        : 'Choose a keyword that starts a reply flow and decide when a teammate should take over.',
    },
    {
      Icon: ShoppingBag,
      title: ar ? 'ربط سلة التجريبي' : 'Salla pilot',
      text: ar
        ? 'زامن الطلبات والشحنات والسلات المتروكة بعد تفعيل تطبيق الشركاء ومنح صلاحيات القراءة.'
        : 'Sync orders, shipments and abandoned carts with a configured partner app and approved read permissions.',
    },
  ];

  return (
    <>
      <MarketingHeader ar={ar} />
      <main className="mx-auto max-w-6xl px-5">
        <section className="grid items-center gap-12 py-14 md:grid-cols-2 md:py-24">
          <div>
            <p className="text-muted-foreground mb-5 flex items-center gap-2 text-sm font-semibold">
              <span className="size-2 rounded-full bg-emerald-500" />
              {ar
                ? 'واتساب لفرق التجارة الإلكترونية'
                : 'WhatsApp for ecommerce teams'}
            </p>
            <h1 className="text-4xl leading-[1.35] font-bold text-balance sm:text-5xl lg:text-6xl">
              {ar
                ? 'كل محادثات متجرك في مكان واحد'
                : 'One inbox for every store conversation'}
            </h1>
            <p className="text-muted-foreground mt-6 max-w-lg text-lg leading-8">
              {ar
                ? 'وزّع محادثات واتساب على فريقك، وتابع فرص البيع من أول سؤال حتى إتمام الطلب.'
                : 'Share WhatsApp chats across your team and follow each sale from the first question to checkout.'}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/signup"
                className="inline-flex items-center gap-3 rounded-full bg-violet-700 px-6 py-3 font-semibold text-white hover:bg-violet-800"
              >
                {ar ? 'أنشئ حساب متجرك' : 'Create a store account'}
                <ArrowUpRight size={18} className="rtl:-scale-x-100" />
              </Link>
              <Link
                href="/pricing"
                className="hover:bg-muted rounded-full border px-5 py-3"
              >
                {ar ? 'قارن الباقات' : 'Compare plans'}
              </Link>
            </div>
          </div>
          <figure className="relative overflow-hidden rounded-[2rem] bg-linear-to-br from-[#25145b] via-[#5236ad] to-[#8969eb] px-5 py-10 text-white sm:p-10">
            <svg
              aria-hidden="true"
              className="absolute inset-0 size-full"
              viewBox="0 0 450 360"
              preserveAspectRatio="xMidYMid slice"
              fill="none"
            >
              {[90, 120, 150, 180, 210, 240, 270, 300].map((r) => (
                <circle
                  key={r}
                  cx="400"
                  cy="30"
                  r={r}
                  stroke="#ffffff"
                  opacity=".17"
                />
              ))}
              <path
                d="M-10 321Q130 128 252 280T469 182"
                stroke="#85ffcc"
                strokeWidth="2"
                strokeDasharray="5 7"
                opacity=".6"
              />
            </svg>
            <figcaption className="relative mb-5 flex items-center gap-2 text-sm font-semibold">
              <MessageSquareText size={18} />
              {ar ? 'مثال توضيحي لمحادثة' : 'Illustrative conversation'}
            </figcaption>
            <div className="relative space-y-5 text-sm leading-7 sm:text-base">
              <p className="w-fit max-w-[86%] rounded-2xl rounded-ss-sm bg-white px-5 py-3 text-slate-900 shadow-lg">
                {ar ? 'هل أقدر أتابع شحنتي؟' : 'Can I track my shipment?'}
              </p>
              <p className="mx-auto w-fit rounded-full bg-black/30 px-4 py-1 text-center text-xs leading-6">
                {ar
                  ? 'تم تعيين المحادثة لفريق الشحن'
                  : 'Assigned to the shipping team'}
              </p>
              <p className="ms-auto w-fit max-w-[88%] rounded-2xl rounded-ee-sm bg-[#aff4dc] px-5 py-3 text-slate-900 shadow-lg">
                {ar
                  ? 'أكيد، افتح تفاصيل الطلب واختر «تتبّع الشحنة».'
                  : 'Yes! Open your order details and choose “Track shipment”.'}
                <CheckCheck
                  aria-hidden="true"
                  className="ms-auto mt-1 text-emerald-800"
                  size={18}
                />
              </p>
            </div>
          </figure>
        </section>
        <section id="features" className="border-t py-14">
          <h2 className="text-3xl font-bold">
            {ar ? 'أدوات فريق المتجر' : 'Tools for your team'}
          </h2>
          <div className="mt-8 grid gap-8 md:grid-cols-3">
            {features.map(({ Icon, title, text }) => (
              <article key={title}>
                <Icon
                  className="mb-4 size-11 rounded-xl bg-violet-100 p-2.5 text-violet-800"
                  aria-hidden="true"
                />
                <h3 className="text-lg font-bold">{title}</h3>
                <p className="text-muted-foreground mt-2 leading-7">{text}</p>
                {Icon === ShoppingBag && (
                  <Link className="mt-3 inline-block underline" href="/salla">
                    {ar ? 'تفاصيل الربط' : 'Explore the Salla pilot'}
                  </Link>
                )}
              </article>
            ))}
          </div>
        </section>
      </main>
      <footer className="mx-auto flex max-w-6xl flex-wrap gap-x-5 gap-y-4 border-t px-5 py-7 text-sm">
        <bdi className="me-auto font-bold">{APP_NAME}</bdi>
        <Link href="/help#faq" className="hover:underline">
          {ar ? 'الأسئلة الشائعة' : 'FAQ'}
        </Link>
        <Link href="/help#contact" className="hover:underline">
          {ar ? 'تواصل معنا' : 'Contact'}
        </Link>
        <Link href="/terms" className="hover:underline">
          {ar ? 'الشروط' : 'Terms'}
        </Link>
        <Link href="/privacy" className="hover:underline">
          {ar ? 'الخصوصية' : 'Privacy'}
        </Link>
        <Link href="/refunds" className="hover:underline">
          {ar ? 'الاسترجاع' : 'Refunds'}
        </Link>
      </footer>
    </>
  );
}
