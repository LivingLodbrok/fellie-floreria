/* =====================================================================
   AUTENTICACIÓN CON GOOGLE  —  js/auth.js
   ---------------------------------------------------------------------
   Usa Supabase Auth (OAuth de Google). Para activarlo:
     1. Crea el proyecto en https://supabase.com y habilita el provider
        Google (Authentication → Providers → Google).
     2. Pega aquí la URL y la anon key del proyecto (Settings → API).
   Mientras SUPABASE_URL esté vacío, el bloque de login queda oculto
   y el resto del sitio funciona igual. Ver BACKEND-PLAN.md.
   ===================================================================== */

import { $ } from "./formato.js";

// 👉 PEGA AQUÍ LAS CREDENCIALES DEL PROYECTO SUPABASE (anon key es pública por diseño)
const SUPABASE_URL = "";
const SUPABASE_ANON_KEY = "";

export async function initAuth() {
  const box = $("#authBox");
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return; // sin backend aún: no se muestra

  // Carga perezosa del SDK solo si hay configuración (no pesa en el sitio base)
  const { createClient } = await import(
    "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm"
  );
  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  box.hidden = false;

  const btnLogin = $("#authLogin");
  const btnLogout = $("#authLogout");
  const avatar = $("#authAvatar");
  const name = $("#authName");

  function pintar(session) {
    const user = session?.user;
    btnLogin.hidden = !!user;
    btnLogout.hidden = !user;
    avatar.hidden = !user;
    name.hidden = !user;
    if (user) {
      avatar.src = user.user_metadata?.avatar_url || "";
      avatar.alt = `Foto de ${user.user_metadata?.full_name || "tu perfil"}`;
      name.textContent = user.user_metadata?.full_name || user.email;
    }
  }

  btnLogin.addEventListener("click", () =>
    supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    })
  );
  btnLogout.addEventListener("click", () => supabase.auth.signOut());

  supabase.auth.onAuthStateChange((_ev, session) => pintar(session));
  const { data } = await supabase.auth.getSession();
  pintar(data.session);
}
