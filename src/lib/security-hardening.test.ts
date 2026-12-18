import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
const migration = (path: string) => readFileSync(join(__dirname, "..", "..", "supabase", "migrations", path), "utf8");
const security = migration("038_saas_security_hardening.sql");
const media = migration("039_private_chat_media.sql");
const billing = migration("040_atomic_billing_events.sql");
describe("SaaS hardening migrations", () => {
  it("explicitly denies browser access to privileged mutations", () => {
    for (const signature of ["check_and_increment_usage(uuid,text,text,bigint)", "refresh_subscription_statuses()", "create_trial_subscription(uuid)", "claim_ai_reply_slot(uuid,integer)", "claim_ai_reply_slot(uuid,uuid,integer)"]) {
      expect(security).toContain("REVOKE ALL ON FUNCTION public." + signature + " FROM PUBLIC, anon, authenticated");
    }
  });
  it("scopes the AI claim and preserves one trial per account", () => {
    expect(security).toContain("account_id = target_account_id");
    expect(security).toContain("assigned_agent_id IS NULL AND NOT ai_autoreply_disabled");
    expect(security).toContain("IF EXISTS (SELECT 1 FROM subscriptions WHERE account_id = target_account_id)");
    expect(security).toContain("FOR UPDATE");
  });
  it("rejects invalid usage increments and mismatched metric keys", () => {
    expect(security).toContain("amount <= 0");
    expect(security).toContain("limit_key IS DISTINCT FROM v_expected_key");
  });
  it("journals billing and changes the bound subscription atomically", () => {
    expect(billing).toContain("ON CONFLICT (provider, event_id) DO NOTHING");
    expect(billing).toContain("provider = p_provider AND provider_subscription_id = p_provider_subscription_id");
    expect(billing).toContain("FOR UPDATE");
    expect(billing).toContain("p_occurred_at <= v_sub.last_provider_event_at");
    expect(billing).toContain("FROM PUBLIC, anon, authenticated");
  });
  it("keeps chat attachments private and account-scoped", () => {
    expect(media).toContain("SET public = false WHERE id = 'chat-media'");
    expect(media).toContain('DROP POLICY IF EXISTS "Chat media is publicly readable"');
    expect(media).toContain("p.user_id = auth.uid()");
  });
});
