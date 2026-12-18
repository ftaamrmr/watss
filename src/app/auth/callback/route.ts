import { createClient } from '@/lib/supabase/server';
import { markRecovery } from '@/lib/auth/recovery';

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const code = params.get('code');
  let location = '/forgot-password?expired=1';
  if (
    code &&
    !params.has('error') &&
    params.get('next') === '/reset-password'
  ) {
    try {
      const client = await createClient();
      const { data, error } = await client.auth.exchangeCodeForSession(code);
      if (
        !error &&
        data.session &&
        'redirectType' in data &&
        data.redirectType === 'recovery'
      ) {
        await markRecovery(data.session.access_token);
        location = '/reset-password';
      }
    } catch {
      /* Do not disclose codes or provider errors. */
    }
  }
  return new Response(null, {
    status: 303,
    headers: {
      Location: location,
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'no-referrer',
    },
  });
}
