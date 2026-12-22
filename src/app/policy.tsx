import Link from 'next/link';
import { getLocale } from '@/i18n/server';
import { COMPANY_NAME } from '@/lib/branding';
import { MarketingHeader } from './marketing-header';

const policies = {
  terms: {
    ar: [
      [
        'شروط الاستخدام',
        'تتيح المنصة للتجار إدارة محادثات العملاء وتوزيعها على الفريق. يعتمد توفر بعض الأدوات على الباقة وإعداد حسابات الطرف الثالث وموافقاتها.',
      ],
      [
        'مسؤولية الحساب',
        'حافظ على سرية بيانات الدخول، وعيّن صلاحيات العاملين بحسب مهامهم، وأزل صلاحيات من يغادر الفريق. أبلغ الدعم فور الاشتباه في وصول غير مصرح به.',
      ],
      [
        'المراسلات',
        'تحقق من موافقة المستلم، واحترم طلبات الإيقاف، والتزم بسياسات واتساب والقوانين السارية. يُحظر إرسال محتوى مضلل أو رسائل جماعية غير مرغوبة.',
      ],
      [
        'الاشتراكات والرسوم',
        'راجع حدود الباقة والسعر ومدة الاشتراك وشروط التجديد قبل تأكيد أي عملية دفع. قد تُحتسب رسوم خدمات Meta أو التطبيقات الخارجية بصورة مستقلة.',
      ],
    ],
    en: [
      [
        'Terms of use',
        'Merchants can manage customer conversations and assign work to their team. Some tools depend on your plan, third-party accounts and approvals.',
      ],
      [
        'Account responsibilities',
        'Keep credentials private, assign permissions by role and remove access when staff leave. Report suspected unauthorized access to support promptly.',
      ],
      [
        'Messaging',
        'Confirm recipient consent, honor opt-outs and comply with WhatsApp policies and applicable law. Do not send misleading content or unsolicited bulk messages.',
      ],
      [
        'Subscriptions and fees',
        'Check limits, pricing, term and renewal conditions before confirming payment. Meta or third-party service fees may apply separately.',
      ],
    ],
  },
  privacy: {
    ar: [
      [
        'سياسة الخصوصية',
        'توضح هذه المسودة أنواع البيانات المرتبطة باستخدام المتجر للمنصة وسبل طلب المساعدة بشأنها.',
      ],
      [
        'البيانات والغرض',
        'تشمل البيانات بحسب الأدوات المفعّلة معلومات الحساب وبيانات التواصل ومحتوى الرسائل والمرفقات وسجلات الطلبات. تستخدم لتشغيل صندوق المحادثات والمزامنة وإدارة الفريق والدعم.',
      ],
      [
        'الخدمات المتصلة',
        'يمر إرسال الرسائل عبر Meta. يتيح ربط سلة قراءة بيانات المتجر ضمن الصلاحيات الممنوحة. راجع الصلاحيات وسياسة كل مزوّد قبل ربطه أو تشغيل أدوات الذكاء الاصطناعي.',
      ],
      [
        'الاحتفاظ والحقوق',
        'فصل التكامل لا يعني حذف جميع السجلات. قد تبقى سجلات المزامنة والأحداث. لطلب الاطلاع أو التصحيح أو الحذف، تواصل مع المتجر المعني أو دعم المنصة بحسب علاقتك بالخدمة. قد يلزم التحقق من الهوية.',
      ],
    ],
    en: [
      [
        'Privacy policy',
        'This draft explains what data may be involved when merchants use the platform and where to direct requests.',
      ],
      [
        'Data and purposes',
        'Depending on enabled features, data may include account details, contact information, messages, attachments and order records. These support inbox operations, synchronization, team management and support.',
      ],
      [
        'Connected services',
        'Messages pass through Meta. Connecting Salla provides read access within approved scopes. Review provider policies and permissions before connecting apps or enabling AI tools.',
      ],
      [
        'Retention and requests',
        'Disconnecting a service may leave sync logs and event records. Contact the relevant merchant or platform support to request access, correction or deletion. Identity verification may be required.',
      ],
    ],
  },
  refunds: {
    ar: [
      [
        'الإلغاء والاسترجاع',
        'تخص هذه المسودة اشتراكات المنصة. إذا اشتريت منتجًا من متجر يستخدم المنصة، فتواصل مع ذلك المتجر مباشرة.',
      ],
      [
        'طلب المراجعة',
        'أرسل إلى الدعم بريد الحساب ورقم الفاتورة وتاريخ العملية وسبب الطلب. لا ترسل بيانات البطاقة أو رمز التحقق.',
      ],
      [
        'المبالغ والتجديد',
        'وضّح ما إذا كنت تطلب إيقاف التجديد أو مراجعة مبلغ مدفوع. تقديم الطلب لا يؤكد تنفيذ الإلغاء أو الاسترجاع. تتحدد الأهلية وفق شروط الشراء والحقوق النظامية السارية.',
      ],
    ],
    en: [
      [
        'Cancellations and refunds',
        'This draft concerns platform subscriptions. If you bought a product from a merchant using the platform, contact that merchant directly.',
      ],
      [
        'Requesting a review',
        'Send support your account email, invoice reference, transaction date and reason. Never share card details or verification codes.',
      ],
      [
        'Payments and renewals',
        'Specify whether you want to stop renewal or dispute a charge. Submitting a request does not confirm cancellation or a refund. Eligibility depends on the purchase terms and applicable statutory rights.',
      ],
    ],
  },
};

export async function Policy({ kind }: { kind: keyof typeof policies }) {
  const locale = await getLocale();
  const ar = locale === 'ar';
  const [intro, ...sections] = policies[kind][locale];
  return (
    <>
      <MarketingHeader ar={ar} />
      <main className="mx-auto max-w-3xl px-5 py-14">
        <p className="bg-muted mb-5 rounded-xl border p-4 text-sm leading-7">
          {ar
            ? 'مسودة للمراجعة القانونية قبل تفعيل الاشتراكات المدفوعة'
            : 'Draft for legal review before paid subscriptions launch'}{' '}
          · <bdi>{COMPANY_NAME}</bdi>
        </p>
        <h1 className="text-3xl font-bold">{intro[0]}</h1>
        <p className="mt-4 leading-8">{intro[1]}</p>
        {sections.map(([heading, body]) => (
          <section className="mt-8" key={heading}>
            <h2 className="text-xl font-semibold">{heading}</h2>
            <p className="text-muted-foreground mt-2 leading-8">{body}</p>
          </section>
        ))}
        <nav className="mt-10 flex flex-wrap gap-4 border-t pt-6 text-sm underline">
          <Link href="/terms">{ar ? 'الشروط' : 'Terms'}</Link>
          <Link href="/privacy">{ar ? 'الخصوصية' : 'Privacy'}</Link>
          <Link href="/refunds">{ar ? 'الاسترجاع' : 'Refunds'}</Link>
          <Link href="/help#contact">{ar ? 'الدعم' : 'Support'}</Link>
        </nav>
      </main>
    </>
  );
}
