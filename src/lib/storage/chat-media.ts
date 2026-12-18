// Stable authenticated reference for private chat attachments.
// Do not persist signed URLs: they expire and act as bearer credentials.
export const CHAT_MEDIA_BUCKET = "chat-media";
export const CHAT_MEDIA_ROUTE = "/api/whatsapp/chat-media";
const LEGACY_PREFIX = "/storage/v1/object/public/chat-media/";
const PATH_PATTERN = /^account-[0-9a-fA-F-]{36}\/[0-9]+-[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/;

export function isChatMediaPath(path: string): boolean {
  return PATH_PATTERN.test(path);
}

export function chatMediaReference(path: string): string {
  if (!isChatMediaPath(path)) throw new Error("Invalid chat attachment path");
  return CHAT_MEDIA_ROUTE + "?path=" + encodeURIComponent(path);
}

export function isOwnedChatMediaPath(path: string, accountId: string): boolean {
  return isChatMediaPath(path) && path.startsWith("account-" + accountId + "/");
}

/** Resolve both stable references and historical public URLs from our own
 * Storage origin. External HTTPS URLs are not rewritten. */
export function getChatMediaPath(value: string, storageUrl = process.env.NEXT_PUBLIC_SUPABASE_URL): string | null {
  if (value.startsWith(CHAT_MEDIA_ROUTE + "?")) {
    const path = new URL(value, "https://local.invalid").searchParams.get("path");
    return path && isChatMediaPath(path) ? path : null;
  }
  if (!storageUrl) return null;
  try {
    const actual = new URL(value);
    const configured = new URL(storageUrl);
    if (actual.origin !== configured.origin || !actual.pathname.startsWith(LEGACY_PREFIX)) return null;
    const path = decodeURIComponent(actual.pathname.slice(LEGACY_PREFIX.length));
    return isChatMediaPath(path) ? path : null;
  } catch {
    return null;
  }
}

export function displayChatMediaUrl(value: string): string {
  const path = getChatMediaPath(value);
  return path ? chatMediaReference(path) : value;
}
