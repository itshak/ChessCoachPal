import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { mailpitMessagesTo } from "./helpers/mailpit";

/**
 * Independently exercises GoTrue admin invitation SMTP against CI Mailpit.
 * The web signup's access-code and no-session gates are covered by
 * beta-signup-route.test.ts; real SendPulse delivery is a separate live gate.
 */
test("BETA: GoTrue admin invitation renders EN, HE and RU transactional emails", async ({ request }) => {
  const admin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
  for(const [locale,expectedCopy] of [
    ["he","ברוכים הבאים"],
    ["ru","Добро пожаловать"],
    ["en","Welcome to ChessCoachPal"],
  ] as const){
  const email = "beta-invite-synthetic-" + randomUUID() + "@example.com";
  const password = "SyntheticInvitePassword123!";
  const metadata = { display_name: "Synthetic Chess Coach", preferred_locale: locale };
  const result = await admin.auth.admin.createUser({
    email, password, email_confirm: false, user_metadata: metadata,
  });
  expect(result.error, result.error?.message).toBeNull();
  const userId = result.data.user?.id;
  expect(userId).toBeTruthy();

  try {
    const invited = await admin.auth.admin.inviteUserByEmail(email, {
      data: metadata, redirectTo: "http://localhost:3000/auth/confirm?next=/dashboard",
    });
    expect(invited.error, invited.error?.message).toBeNull();
    expect(invited.data.user?.id).toBe(userId);
    const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const before = await client.auth.signInWithPassword({email, password});
    expect(before.error?.code).toBe("email_not_confirmed");
    await expect.poll(async () => (await mailpitMessagesTo(request, email)).length, {
      timeout: 10000,
    }).toBe(1);
    const messages = await mailpitMessagesTo(request, email);
    expect(messages[0].Subject.toLowerCase()).toContain("invit");
    const full = await request.get(`${process.env.CCP_MAIL_TEST_ORIGIN??"http://127.0.0.1:54324"}/api/v1/message/${messages[0].ID}`);
    expect(full.status(),await full.text()).toBe(200);
    const rendered=await full.json() as {HTML?:string;Text?:string};
    expect(rendered.HTML).toContain(`lang="${locale}"`);
    expect(rendered.HTML).toContain(`dir="${locale==="he"?"rtl":"ltr"}"`);
    expect(rendered.HTML).toContain(expectedCopy);

    // Follow the actual token embedded by GoTrue, not a fabricated link.
    const href = rendered.HTML?.match(/href="([^"]*token_hash=[^"]+)"/)?.[1];
    expect(href).toBeTruthy();
    const link = new URL(href!.replaceAll("&amp;", "&"));
    expect(link.pathname).toBe("/auth/confirm");
    expect(link.searchParams.get("type")).toBe("invite");
    const verified = await client.auth.verifyOtp({type:"invite",token_hash:link.searchParams.get("token_hash")!});
    expect(verified.error, verified.error?.message).toBeNull();
    expect(verified.data.user?.id).toBe(userId);
    expect(verified.data.session).toBeTruthy();
    const login = await client.auth.signInWithPassword({email,password});
    expect(login.error, login.error?.message).toBeNull();
    expect(login.data.user?.id).toBe(userId);
    const replay = await client.auth.verifyOtp({type:"invite",token_hash:link.searchParams.get("token_hash")!});
    expect(replay.error).toBeTruthy();
    const readback = await admin.auth.admin.getUserById(userId!);
    expect(readback.error).toBeNull();
    expect(readback.data.user?.email).toBe(email);
    expect(readback.data.user?.email_confirmed_at).toBeTruthy();
  } finally {
    expect((await admin.auth.admin.deleteUser(userId!)).error).toBeNull();
  }
  }
});
