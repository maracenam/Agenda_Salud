import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Limpia la clave secreta tal como suele quedar al pegarla en Vercel: con comillas, espacios,
 * saltos de línea o con el nombre de la variable adelante ("SUPABASE_SECRET_KEY=...").
 */
export function limpiarClave(valor: string | undefined): string | null {
  if (!valor) return null;
  let v = valor.trim().replace(/^SUPABASE_SECRET_KEY\s*=\s*/, "").trim();
  v = v.replace(/^["']([^]*)["']$/, "$1").replace(/\s+/g, "");
  return v || null;
}

/** Cliente con permisos totales. Solo para tareas del servidor (recordatorios, registrar pacientes). */
export function crearClienteAdmin() {
  const key = limpiarClave(process.env.SUPABASE_SECRET_KEY);
  if (!key) return null;
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
