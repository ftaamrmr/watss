import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const code = params.get('code');
  const next = params.get('next') ?? '';
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      if (
        next === '/reset-password' ||
        /^\/join\/[A-Za-z0-9_-]{43}$/.test(next)
      ) {
        redirect(next);
      }
      redirect('/dashboard');
    }
  }
  return new Response(
    'This link is invalid or expired. Open the latest link in the browser where you requested it, or request another link.\nانتهت صلاحية الرابط أو تعذّر التحقق منه. افتح أحدث رابط في المتصفح نفسه أو اطلب رابطًا جديدًا.',
    {
      status: 400,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    }
  );
}
