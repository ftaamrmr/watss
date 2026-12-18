'use server';
import { createClient } from '@/lib/supabase/server';
import { markRecovery, recoveryClient } from '@/lib/auth/recovery';

export async function verifyRecovery(email: string, token: string) {
  if (
    typeof email !== 'string' ||
    typeof token !== 'string' ||
    !/^\d{6,10}$/.test(token) ||
    email.length > 254 ||
    !email.trim()
  )
    return false;
  try {
    const client = await createClient();
    const { data, error } = await client.auth.verifyOtp({
      type: 'recovery',
      email: email.trim(),
      token,
    });
    if (error || !data.session) return false;
    await markRecovery(data.session.access_token);
    return true;
  } catch {
    return false;
  }
}

export async function finishRecovery(password: string, confirmation: string) {
  if (
    typeof password !== 'string' ||
    password.length < 10 ||
    password !== confirmation
  )
    return 'invalid';
  try {
    const ctx = await recoveryClient();
    if (!ctx) return 'expired';
    const { error } = await ctx.client.auth.updateUser({ password });
    if (error) return 'rejected';
    ctx.clear();
    return 'saved';
  } catch {
    return 'failed';
  }
}
