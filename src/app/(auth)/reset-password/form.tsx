'use client';
import { useState } from 'react';
import { useT } from '@/i18n/provider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { finishRecovery } from './actions';

export default function ResetForm({ email }: { email: string }) {
  const ar = useT().locale === 'ar';
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [saved, setSaved] = useState(false);
  const messages = {
    invalid: ar
      ? 'أدخل كلمتين متطابقتين من 10 أحرف على الأقل.'
      : 'Use at least 10 characters and match both entries.',
    expired: ar
      ? 'انتهت الجلسة. اطلب رابطًا جديدًا.'
      : 'Session expired. Request a new link.',
    rejected: ar
      ? 'تعذّر الحفظ. جرّب كلمة أقوى لم تستخدمها سابقًا.'
      : 'Try a stronger password you have not used before.',
    failed: ar
      ? 'تعذّر إتمام الطلب. تحقق من الاتصال.'
      : 'Could not complete the request. Check your connection.',
    saved: ar ? 'تم تغيير كلمة المرور.' : 'Password updated.',
  };
  return (
    <main className="grid min-h-screen place-items-center px-4">
      <form
        className="bg-card grid w-full max-w-md gap-5 rounded-xl border p-7"
        onSubmit={async (e) => {
          e.preventDefault();
          const values = new FormData(e.currentTarget);
          setBusy(true);
          try {
            const status = await finishRecovery(
              String(values.get('password')),
              String(values.get('confirm'))
            );
            setMessage(messages[status]);
            setSaved(status === 'saved');
          } catch {
            setMessage(messages.failed);
          } finally {
            setBusy(false);
          }
        }}
      >
        <h1 className="text-xl font-bold">
          {ar ? 'تعيين كلمة مرور جديدة' : 'Set a new password'}
        </h1>
        <bdi>{email}</bdi>
        {!saved && (
          <>
            <label>
              {ar
                ? 'كلمة المرور الجديدة (10 أحرف على الأقل)'
                : 'New password (10 characters minimum)'}
              <Input
                name="password"
                type="password"
                autoComplete="new-password"
                minLength={10}
                required
              />
            </label>
            <label>
              {ar ? 'تأكيد كلمة المرور' : 'Confirm password'}
              <Input
                name="confirm"
                type="password"
                autoComplete="new-password"
                minLength={10}
                required
              />
            </label>
            <Button disabled={busy}>
              {ar ? 'حفظ كلمة المرور' : 'Save password'}
            </Button>
          </>
        )}
        <p role="status">{message}</p>
        <a
          className="underline"
          href={saved ? '/dashboard' : '/forgot-password'}
        >
          {saved
            ? ar
              ? 'فتح لوحة التحكم'
              : 'Open dashboard'
            : ar
              ? 'طلب رابط جديد'
              : 'Request a new link'}
        </a>
      </form>
    </main>
  );
}
