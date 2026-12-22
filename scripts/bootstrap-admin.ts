/**
 * Invite the first admin (or promote an existing user).
 *   pnpm tsx --env-file=.env.local scripts/bootstrap-admin.ts you@example.com "Your Name"
 * Uses the service role key; run it on your own machine only.
 */
import { createClient } from "@supabase/supabase-js";

const [email, name = ""] = process.argv.slice(2);
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!email || !url || !key) {
  console.error("Usage: bootstrap-admin.ts <email> [name]  (needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY)");
  process.exit(1);
}
const supabase = createClient(url, key, { auth: { persistSession: false } });

async function main() {
  let id: string | undefined;
  const invited = await supabase.auth.admin.inviteUserByEmail(email, { data: { name } });
  if (invited.error) {
    const { data } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
    id = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase())?.id;
    if (!id) throw invited.error;
    console.log("User already exists; promoting.");
  } else {
    id = invited.data.user.id;
    console.log(`Invite sent to ${email}.`);
  }
  const { error } = await supabase.from("profiles").update({ role: "admin", active: true }).eq("id", id);
  if (error) throw error;
  console.log("Role set to admin.");
}
main().catch((e) => { console.error(e); process.exit(1); });
