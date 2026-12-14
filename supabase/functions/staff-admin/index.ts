// Fateh POS — Edge Function "staff-admin"
// Hanya admin boleh panggil. Fungsi: tambah staff, kemas kini akses, reset PIN.
// Deploy: Supabase Dashboard → Edge Functions → Deploy a new function →
//         nama: staff-admin → tampal fail ini → Deploy.
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authHeader = req.headers.get("Authorization") ?? "";

    // 1. Siapa yang panggil?
    const asUser = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
    const { data: { user } } = await asUser.auth.getUser();
    if (!user) return json({ error: "Sila log masuk semula" }, 401);

    const admin = createClient(url, service, { auth: { persistSession: false } });
    const { data: me } = await admin.from("profiles").select("role,active").eq("id", user.id).single();
    if (!me || me.role !== "admin" || !me.active) return json({ error: "Hanya admin dibenarkan" }, 403);

    const body = await req.json();
    const domain = String(body.domain || "fatehpos.app");
    const pinOk = (p: string) => /^\d{6}$/.test(p);

    if (body.action === "create") {
      const code = String(body.staff_code || "").trim().toUpperCase();
      if (!/^[A-Z0-9]{3,12}$/.test(code)) return json({ error: "ID staff tak sah (3–12 huruf/nombor)" }, 400);
      if (!pinOk(body.pin)) return json({ error: "PIN mesti 6 digit" }, 400);
      const { data: created, error } = await admin.auth.admin.createUser({
        email: `${code.toLowerCase()}@${domain}`, password: body.pin, email_confirm: true,
      });
      if (error) return json({ error: error.message.includes("already") ? "ID staff sudah wujud" : error.message }, 400);
      const { error: e2 } = await admin.from("profiles").insert({
        id: created.user.id, staff_code: code, name: String(body.name || code),
        role: body.role === "admin" ? "admin" : "staff", perms: body.perms || {}, active: true,
      });
      if (e2) { await admin.auth.admin.deleteUser(created.user.id); return json({ error: e2.message }, 400); }
      return json({ ok: true, id: created.user.id });
    }

    if (body.action === "update") {
      const patch: Record<string, unknown> = {};
      if (body.name !== undefined) patch.name = String(body.name);
      if (body.role !== undefined) patch.role = body.role === "admin" ? "admin" : "staff";
      if (body.perms !== undefined) patch.perms = body.perms;
      if (body.active !== undefined) patch.active = !!body.active;
      if (body.id === user.id && (patch.active === false || patch.role === "staff"))
        return json({ error: "Admin tak boleh nyahaktif atau turunkan akaun sendiri" }, 400);
      const { error } = await admin.from("profiles").update(patch).eq("id", body.id);
      if (error) return json({ error: error.message }, 400);
      if (body.active !== undefined)
        await admin.auth.admin.updateUserById(body.id, { ban_duration: body.active ? "none" : "876000h" });
      return json({ ok: true });
    }

    if (body.action === "reset_pin") {
      if (!pinOk(body.pin)) return json({ error: "PIN mesti 6 digit" }, 400);
      const { error } = await admin.auth.admin.updateUserById(body.id, { password: body.pin });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }

    return json({ error: "Tindakan tidak dikenali" }, 400);
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
