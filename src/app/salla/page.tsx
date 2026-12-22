import Link from 'next/link';
import { getLocale } from '@/i18n/server';
import { MarketingHeader } from '../marketing-header';
import { publicMetadata } from '../public-metadata';

export const generateMetadata = () => publicMetadata('/salla');

export default async function SallaOverview() {
  const ar = (await getLocale()) === 'ar';
  const steps = ar
    ? [
        'تأكّد من إعداد تطبيق تجريبي في بوابة شركاء سلة ومن تسجيل عنوان العودة الصحيح لدى مشغّل المنصة.',
        'سجّل الدخول بحساب مدير المتجر، وافتح تكامل سلة. راجع اسم المتجر وصلاحيات القراءة قبل الموافقة على الربط.',
        'ابدأ المزامنة وراجع حالة آخر تشغيل في صفحة التكامل. إذا سحبت التفويض من سلة، راجع حالة الاتصال قبل إعادة المزامنة.',
      ]
    : [
        'Check that a test partner app is configured and that your platform operator has registered the correct callback URL.',
        'Sign in as a store administrator and open the Salla integration. Check the store name and read permissions before authorizing access.',
        'Start a sync and review the last run on the integration page. If you revoke authorization in Salla, check the connection before syncing again.',
      ];
  return (
    <>
      <MarketingHeader ar={ar} />
      <main className="mx-auto max-w-3xl px-5 py-14">
        <h1 className="text-4xl font-bold">
          {ar ? 'ربط سلة التجريبي' : 'Salla integration pilot'}
        </h1>
        <p className="mt-5 text-lg leading-8">
          {ar
            ? 'يتيح الربط قراءة المنتجات والعملاء والطلبات والشحنات والسلات المتروكة وفق صلاحيات المتجر. يتطلب الاختبار متجرًا تجريبيًا وتطبيقًا مهيّأً في بوابة الشركاء.'
            : 'The integration can read products, customers, orders, shipments and abandoned carts within your approved permissions. Testing requires a sandbox store and a configured partner app.'}
        </p>
        <h2 className="mt-9 text-xl font-bold">
          {ar ? 'خطوات التوصيل' : 'Connection steps'}
        </h2>
        <ol className="my-5 list-decimal space-y-4 ps-6 leading-8">
          {steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <aside className="bg-muted rounded-2xl border p-6 leading-8">
          {ar
            ? 'المزامنة وحدها لا ترسل تذكيرات بالسلات أو تنشئ كوبونات. لا يعني توفر الربط التجريبي اعتماد التطبيق في متجر تطبيقات سلة.'
            : 'Syncing alone does not send cart reminders or create coupons. Pilot access does not imply Salla marketplace approval.'}
        </aside>
        <div className="mt-8 flex flex-wrap items-center gap-6">
          <Link
            className="rounded-full bg-violet-700 px-5 py-3 font-semibold text-white hover:bg-violet-800"
            href="/integrations/salla"
          >
            {ar ? 'فتح إعدادات سلة' : 'Open Salla settings'}
          </Link>
          <Link href="/help#contact" className="underline">
            {ar ? 'تواصل مع الدعم' : 'Contact support'}
          </Link>
        </div>
      </main>
    </>
  );
}
