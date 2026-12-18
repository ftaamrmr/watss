import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { CHAT_MEDIA_BUCKET, isOwnedChatMediaPath } from "@/lib/storage/chat-media";

export const dynamic = "force-dynamic";
const PRIVATE_HEADERS = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

export async function GET(request: Request) {
  const path = new URL(request.url).searchParams.get("path");
  const db = await createClient();
  const { data: { user }, error: authError } = await db.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: PRIVATE_HEADERS });
  }
  const { data: profile, error } = await db.from("profiles")
    .select("account_id").eq("user_id", user.id).maybeSingle();
  if (error || !profile?.account_id || !path || !isOwnedChatMediaPath(path, profile.account_id)) {
    return NextResponse.json({ error: "Media not found" }, { status: 404, headers: PRIVATE_HEADERS });
  }
  // User-scoped Storage client also enforces the bucket's SELECT policy.
  const { data, error: signError } = await db.storage.from(CHAT_MEDIA_BUCKET).createSignedUrl(path, 60);
  if (signError || !data?.signedUrl) {
    return NextResponse.json({ error: "Media not found" }, { status: 404, headers: PRIVATE_HEADERS });
  }
  return new NextResponse(null, { status: 302, headers: { ...PRIVATE_HEADERS, Location: data.signedUrl } });
}
