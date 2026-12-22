import { expect, it, vi } from "vitest"
import { verifiedOperatorSession } from "./admin"
import type { SupabaseClient } from "@supabase/supabase-js"

it.each([
  ["aal1", null, false],
  ["aal2", null, true],
  ["aal2", new Error("unavailable"), false],
  [undefined, null, false],
])("requires a verified current session (%s, %s)", async (currentLevel, error, expected) => {
  const getAuthenticatorAssuranceLevel = vi.fn().mockResolvedValue({data:{currentLevel, nextLevel:"aal2"},error})
  const db = {auth:{mfa:{getAuthenticatorAssuranceLevel}}} as unknown as SupabaseClient
  expect(await verifiedOperatorSession(db)).toBe(expected)
})
