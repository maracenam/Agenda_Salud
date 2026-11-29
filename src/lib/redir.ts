import { redirect } from "next/navigation";

/**
 * Redirige a `ruta` agregando ?error= o ?ok= (se quitan los anteriores). Los formularios con
 * campos para escribir no usan ?error=: devuelven `fallo(...)` para no borrar lo escrito.
 */
export function volver(ruta: string, tipo: "error" | "ok", mensaje: string, campo?: string): never {
  const [sinAncla, ancla = ""] = ruta.split("#");
  const [camino, query = ""] = sinAncla.split("?");
  const p = new URLSearchParams(query);
  p.delete("error");
  p.delete("ok");
  p.delete("campo");
  p.set(tipo, mensaje);
  if (campo && /^[a-z_]{1,40}$/.test(campo)) p.set("campo", campo);
  redirect(`${camino}?${p.toString().replace(/\+/g, "%20")}${ancla ? `#${ancla}` : ""}`);
}

/** Error que un formulario (components/formulario.tsx) muestra sin recargar ni borrar lo escrito. */
export type Fallo = { error: string; campo?: string };
export const fallo = (error: string, campo?: string): Fallo => (campo ? { error, campo } : { error });

const BASE = "http://agenda.invalid";

/**
 * Solo permite redirecciones internas. Bloquea "//otro.cl", "/\otro.cl" (los navegadores
 * tratan "\" como "/"), sus versiones codificadas y caracteres de control.
 */
export function rutaSegura(r: FormDataEntryValue | string | null | undefined, porDefecto: string) {
  const s = typeof r === "string" ? r : "";
  if (!s.startsWith("/") || s.startsWith("//") || s.length > 512) return porDefecto;
  if (/[\\\u0000-\u001f\u007f]/.test(s) || /%(5c|2f|0[0-9a-f]|1[0-9a-f])/i.test(s.slice(0, 4))) return porDefecto;
  try {
    const u = new URL(s, BASE);
    if (u.origin !== BASE) return porDefecto;
    return u.pathname + u.search + u.hash;
  } catch {
    return porDefecto;
  }
}
