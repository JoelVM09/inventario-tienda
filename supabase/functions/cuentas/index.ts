// Crea una cuenta, o cambia su contraseña, usando un codigo de invitacion de un solo uso.
// Es publica a proposito (quien la usa todavia no tiene cuenta): lo que la protege es el codigo.
import { createClient } from "npm:@supabase/supabase-js@2";

const cabeceras = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const responder = (datos: unknown, estado = 200) => new Response(JSON.stringify(datos), { status: estado, headers: cabeceras });

const llaves = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
const admin = createClient(Deno.env.get("SUPABASE_URL")!, llaves.default ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(async (peticion) => {
  if (peticion.method === "OPTIONS") return new Response("ok", { headers: cabeceras });
  if (peticion.method !== "POST") return responder({ error: "Metodo no permitido" }, 405);
  try {
    const d = await peticion.json().catch(() => ({}));
    const codigo = String(d.codigo ?? "").slice(0, 40);
    const correo = String(d.correo ?? "").trim().toLowerCase().slice(0, 200);
    const clave = String(d.clave ?? "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) return responder({ error: "Escribe un correo valido." }, 400);
    if (clave.length < 8 || clave.length > 72) return responder({ error: "La contraseña debe tener entre 8 y 72 letras o numeros." }, 400);

    const { data: v, error } = await admin.rpc("cuenta_validar", { p_codigo: codigo, p_correo: correo });
    if (error) throw error;
    if (!v) {
      await new Promise((ok) => setTimeout(ok, 1000)); // frena a quien prueba codigos
      return responder({ error: "El codigo no sirve o ya vencio. Pide uno nuevo." }, 400);
    }
    let usuario = v.user as string | null;
    if (usuario) {
      const r = await admin.auth.admin.updateUserById(usuario, { email: correo, password: clave, email_confirm: true });
      if (r.error) return responder({ error: motivo(r.error) }, 400);
    } else {
      const r = await admin.auth.admin.createUser({ email: correo, password: clave, email_confirm: true });
      if (r.error) return responder({ error: motivo(r.error) }, 400);
      usuario = r.data.user.id;
    }
    const l = await admin.rpc("cuenta_ligar", { p_codigo: codigo, p_user: usuario });
    if (l.error || !l.data) {
      if (!v.user) await admin.auth.admin.deleteUser(usuario); // no dejar una cuenta suelta
      return responder({ error: "El codigo ya se uso. Pide uno nuevo." }, 400);
    }
    return responder({ ok: true, nombre: v.nombre });
  } catch (error) {
    console.error(error instanceof Error ? error.message : JSON.stringify(error));
    return responder({ error: "No se pudo completar. Intenta otra vez." }, 500);
  }
});

function motivo(e: { code?: string; message: string }) {
  if (e.code === "email_exists") return "Ese correo ya lo usa otra persona del equipo.";
  if (e.code === "weak_password") return "Esa contraseña es muy facil. Usa una mas larga.";
  console.error(e.code, e.message);
  return "No se pudo crear la cuenta. Intenta otra vez.";
}
