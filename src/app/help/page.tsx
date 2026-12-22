import Link from 'next/link';
import { getLocale } from '@/i18n/server';
import { SUPPORT_EMAIL } from '@/lib/branding';
import { MarketingHeader } from '../marketing-header';
import { publicMetadata } from '../public-metadata';

export const generateMetadata = () => publicMetadata('/help');

export default async function HelpPage() {
  const ar = (await getLocale()) === 'ar';
  const questions = ar
    ? [
        [
          'كيف أبدأ؟',
          'أنشئ حسابًا بالبريد الإلكتروني. افتح رابط التأكيد في المتصفح نفسه، ثم أكمل بيانات المتجر. إذا انتهت صلاحية رابط استعادة كلمة المرور، اطلب رابطًا جديدًا من صفحة الدخول.',
        ],
        [
          'ما الذي أحتاجه لربط واتساب؟',
          'يلزم حساب واتساب للأعمال ورقم مهيّأ لدى Meta. افتح إعدادات واتساب في حساب المتجر، وأدخل معرّفات الحساب والرقم ورمز الوصول في الحقول المخصصة. لا تشارك الرمز مع الدعم.',
        ],
        [
          'كيف أربط متجر سلة؟',
          'الربط تجريبي ويتطلب تفعيل تطبيق الشركاء. بصفتك مديرًا، افتح تكامل سلة، وراجع صلاحيات القراءة في سلة قبل الموافقة. بعد العودة ابدأ المزامنة وراجع حالتها.',
        ],
        [
          'هل ترسل المزامنة رسائل لعملائي؟',
          'مزامنة سجلات سلة وحدها لا ترسل رسائل تلقائية أو تنشئ كوبونات. تأكد من موافقة العميل والتزامك بقواعد قوالب واتساب قبل إرسال أي حملة.',
        ],
        [
          'كيف أضيف موظفًا؟',
          'من إعدادات الفريق أرسل دعوة للموظف واختر الصلاحية المناسبة. اطلب منه فتح رابط الدعوة بحسابه الشخصي بدل مشاركة كلمة المرور.',
        ],
      ]
    : [
        [
          'How do I start?',
          'Sign up with your email, open the confirmation link in the same browser and complete your store details. If a password reset link expires, request another one from the sign-in page.',
        ],
        [
          'What do I need for WhatsApp?',
          'Prepare a WhatsApp Business account and phone number with Meta. Enter the account ID, phone number ID and access token in the WhatsApp settings. Never share your token with support.',
        ],
        [
          'How do I connect Salla?',
          'This pilot requires a configured partner app. As an administrator, open the Salla integration and review read permissions in Salla before approving. Start a sync when you return and check its status.',
        ],
        [
          'Will syncing message my customers?',
          'Syncing Salla records alone does not send messages or create coupons. Confirm customer consent and follow WhatsApp template requirements before sending campaigns.',
        ],
        [
          'How do I add staff?',
          'Invite a teammate from team settings and choose an appropriate role. Ask them to open their invitation with their own account. Keep your password private.',
        ],
      ];
  const email =
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(SUPPORT_EMAIL) &&
    !/@example\.(com|org|net)$/i.test(SUPPORT_EMAIL);
  return (
    <>
      <MarketingHeader ar={ar} />
      <main className="mx-auto max-w-3xl px-5 py-14">
        <h1 className="text-4xl font-bold">
          {ar ? 'مركز المساعدة' : 'Help center'}
        </h1>
        <h2 id="faq" className="mt-10 mb-3 text-lg font-semibold">
          {ar ? 'الأسئلة الشائعة' : 'Frequently asked questions'}
        </h2>
        {questions.map(([question, answer]) => (
          <details key={question} className="border-b py-5">
            <summary className="cursor-pointer font-semibold">
              {question}
            </summary>
            <p className="text-muted-foreground mt-3 leading-8">{answer}</p>
          </details>
        ))}
        <section
          id="contact"
          className="bg-card ring-border mt-10 rounded-2xl p-6 ring-1"
        >
          <h2 className="text-xl font-bold">
            {ar ? 'تواصل معنا' : 'Contact us'}
          </h2>
          {email ? (
            <>
              <p className="my-3">
                {ar
                  ? 'اذكر الصفحة ووقت المشكلة، وتجنّب إرسال كلمات المرور وبيانات العملاء.'
                  : 'Include the page and time of the issue. Omit passwords and customer data.'}
              </p>
              <a className="underline" href={'mailto:' + SUPPORT_EMAIL}>
                <bdi>{SUPPORT_EMAIL}</bdi>
              </a>
            </>
          ) : (
            <p className="mt-3">
              {ar
                ? 'بريد الدعم غير متاح حاليًا. لمشكلات الدخول، يمكنك طلب رابط جديد.'
                : 'Support email is currently unavailable. For sign-in issues, request a new reset link.'}
            </p>
          )}
          <Link href="/forgot-password" className="mt-4 block underline">
            {ar ? 'استعادة كلمة المرور' : 'Reset password'}
          </Link>
        </section>
      </main>
    </>
  );
}
