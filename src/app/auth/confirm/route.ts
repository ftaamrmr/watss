import { createClient } from '@/lib/supabase/server';
import { signupDestination, validInvite } from '@/lib/auth/signup';

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const code = params.get('code');
  const invite = validInvite(params.get('invite'));
  let location =
    '/login?confirmation=expired' + (invite ? '&invite=' + invite : '');
  if (code && !params.has('error')) {
    try {
      const client = await createClient();
      const { data, error } = await client.auth.exchangeCodeForSession(code);
      if (!error && data.session) location = signupDestination(invite);
    } catch {
      // Never include provider errors, session data or codes in redirects.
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
