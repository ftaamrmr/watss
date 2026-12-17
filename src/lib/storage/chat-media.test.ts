import { describe, expect, it } from "vitest";
import { chatMediaReference, getChatMediaPath, isOwnedChatMediaPath } from "./chat-media";
const a = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const b = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const path = "account-" + a + "/123-file.pdf";
describe("private chat media", () => {
  it("round-trips stable references", () => {
    expect(getChatMediaPath(chatMediaReference(path))).toBe(path);
  });
  it("recognizes only its own storage origin", () => {
    const host = "https://project.supabase.co";
    const suffix = "/storage/v1/object/public/chat-media/" + path;
    expect(getChatMediaPath(host + suffix, host)).toBe(path);
    expect(getChatMediaPath("https://other.example" + suffix, host)).toBeNull();
  });
  it("rejects cross-workspace and traversal paths", () => {
    expect(isOwnedChatMediaPath(path, a)).toBe(true);
    expect(isOwnedChatMediaPath(path, b)).toBe(false);
    expect(isOwnedChatMediaPath(path + "/../../private.pdf", a)).toBe(false);
    expect(getChatMediaPath("/api/whatsapp/chat-media?path=../data")).toBeNull();
  });
});
