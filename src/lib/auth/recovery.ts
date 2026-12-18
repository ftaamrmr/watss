import { createHmac } from 'node:crypto';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';

const key = 'watss-recovery';
function digest(token: string, expires: string) {
  const secret = process.env.ENCRYPTION_KEY;
  if (!secret || !/^[a-f0-9]{64}$/i.test(secret))
    throw new Error('Missing recovery key');
  return createHmac('sha256', Buffer.from(secret, 'hex'))
    .update('watss:recovery:' + expires + ':' + token)
    .digest('hex');
}
export async function markRecovery(token: string) {
  const expires = String(Date.now() + 900000);
  (await cookies()).set(key, expires + '.' + digest(token, expires), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/reset-password',
    maxAge: 900,
  });
}

export async function recoveryClient() {
  const jar = await cookies();
  const marker = jar.get(key)?.value;
  if (!marker) return null;
  const [expires] = marker.split('.');
  if (!/^\d{13}$/.test(expires) || Number(expires) <= Date.now()) return null;
  const client = await createClient();
  const {
    data: { session },
  } = await client.auth.getSession();
  if (
    !session ||
    expires + '.' + digest(session.access_token, expires) !== marker
  )
    return null;
  const {
    data: { user },
    error,
  } = await client.auth.getUser(session.access_token);
  if (error || !user) return null;
  return {
    client,
    user,
    clear: () => jar.set(key, '', { path: '/reset-password', maxAge: 0 }),
  };
}
