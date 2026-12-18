import { redirect } from 'next/navigation';
import { recoveryClient } from '@/lib/auth/recovery';
import ResetForm from './form';

export default async function ResetPassword() {
  const ctx = await recoveryClient();
  if (!ctx) redirect('/forgot-password?expired=1');
  return <ResetForm email={ctx.user.email ?? ''} />;
}
