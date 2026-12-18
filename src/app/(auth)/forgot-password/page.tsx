'use client';

import { verifyRecovery } from '../reset-password/actions';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { MessageSquare, CheckCircle, ArrowLeft } from 'lucide-react';

import { T, useT } from '@/i18n/provider';
export default function ForgotPasswordPage() {
  const { t, locale } = useT();
  const ar = locale === 'ar';
  const [otp, setOtp] = useState('');
  const failed = ar
    ? 'تعذّر تنفيذ الطلب. تحقق من الاتصال وحاول مجددًا.'
    : 'Unable to complete the request. Check your connection and try again.';

  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('expired'))
      setError(
        ar
          ? 'تعذّر فتح رابط الاستعادة. اطلب رابطًا جديدًا وافتحه في المتصفح نفسه.'
          : 'Request another link and open it in this browser.'
      );
  }, [ar]);
  const supabase = createClient();

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        {
          redirectTo:
            window.location.origin + '/auth/callback?next=/reset-password',
        }
      );
      if (error) {
        setError(failed);
        return;
      }
      setSuccess(true);
    } catch {
      setError(failed);
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <div className="bg-background flex min-h-screen items-center justify-center px-4">
        <Card className="border-border bg-card w-full max-w-md">
          <CardHeader className="items-center text-center">
            <div className="bg-primary/10 mb-2 flex h-12 w-12 items-center justify-center rounded-xl">
              <CheckCircle className="text-primary h-6 w-6" />
            </div>
            <CardTitle className="text-foreground text-xl">
              <T k="auth_forgot_password_page.002" />
            </CardTitle>
            <CardDescription className="text-muted-foreground">
              {t('auth_forgot_password_page.009', { email })}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="mb-4 text-sm">
              {ar
                ? 'افتح الرابط في المتصفح نفسه. إذا وصل رمز استعادة، أدخله هنا.'
                : 'Open the link in this browser. If your email includes a recovery code, enter it here.'}
            </p>
            <form
              className="mb-4 grid gap-3"
              onSubmit={async (e) => {
                e.preventDefault();
                setLoading(true);
                setError(null);
                try {
                  if (await verifyRecovery(email, otp.trim()))
                    window.location.replace('/reset-password');
                  else
                    setError(
                      ar
                        ? 'الرمز غير صحيح أو انتهت صلاحيته.'
                        : 'Invalid or expired code.'
                    );
                } catch {
                  setError(failed);
                } finally {
                  setLoading(false);
                }
              }}
            >
              <label>
                {ar ? 'رمز استعادة كلمة المرور' : 'Recovery code'}
                <Input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  dir="ltr"
                  maxLength={10}
                  required
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                />
              </label>
              {error && <p role="alert">{error}</p>}
              <Button disabled={loading}>
                {ar ? 'تحقق من الرمز' : 'Verify code'}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={loading}
                onClick={() => {
                  setOtp('');
                  setError(null);
                  setSuccess(false);
                }}
              >
                {ar ? 'طلب رسالة جديدة' : 'Request a new email'}
              </Button>
            </form>
            <Link href="/login">
              <Button
                variant="outline"
                className="border-border text-muted-foreground hover:bg-muted hover:text-foreground w-full"
              >
                <T k="auth_forgot_password_page.003" />
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="bg-background flex min-h-screen items-center justify-center px-4">
      <Card className="border-border bg-card w-full max-w-md">
        <CardHeader className="items-center text-center">
          <div className="bg-primary/10 mb-2 flex h-12 w-12 items-center justify-center rounded-xl">
            <MessageSquare className="text-primary h-6 w-6" />
          </div>
          <CardTitle className="text-foreground text-xl">
            <T k="auth_forgot_password_page.001" />
          </CardTitle>
          <CardDescription className="text-muted-foreground">
            <T k="auth_forgot_password_page.004" />
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleReset} className="flex flex-col gap-4">
            {error && (
              <div className="rounded-lg border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-400">
                {error}
              </div>
            )}

            <div className="flex flex-col gap-2">
              <Label htmlFor="email" className="text-muted-foreground">
                <T k="auth_forgot_password_page.005" />
              </Label>
              <Input
                id="email"
                type="email"
                placeholder={t('auth_forgot_password_page.006')}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="border-border bg-muted text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-primary/20"
              />
            </div>

            <Button
              type="submit"
              disabled={loading}
              className="bg-primary text-primary-foreground hover:bg-primary/90 mt-2 h-10 w-full disabled:opacity-50"
            >
              {loading
                ? t('auth_forgot_password_page.007')
                : t('auth_forgot_password_page.008')}
            </Button>
          </form>

          <Link
            href="/login"
            className="text-muted-foreground hover:text-foreground mt-6 flex items-center justify-center gap-2 text-sm"
          >
            <ArrowLeft className="h-4 w-4" />
            <T k="auth_forgot_password_page.003" />
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
