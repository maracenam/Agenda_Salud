/**
 * Borradores de formularios largos (por ahora Mi perfil profesional). Si la profesional sale de
 * la página sin guardar, lo que llevaba escrito queda en sessionStorage de esa pestaña y se
 * recupera al volver. Lógica pura: la lectura y escritura del DOM está en components/formulario.
 */

/** Valor de un campo: texto (input, textarea, select, radio elegido) o marcado (checkbox). */
export type ValorCampo = string | boolean;
export type Campos = Record<string, ValorCampo>;

/** Un borrador vale un día. Pasado eso se descarta: los datos guardados pueden haber cambiado. */
export const DURACION_BORRADOR_MS = 24 * 60 * 60 * 1000;
const MAX_CAMPOS = 100;
const MAX_LARGO = 5000;
const NOMBRE = /^[a-z_][a-z0-9_]{0,59}$/i;
const PROHIBIDOS = new Set(["__proto__", "constructor", "prototype"]);

/** Clave en sessionStorage. Incluye la cuenta para que un borrador no se cruce entre sesiones. */
export const claveBorrador = (formulario: string, cuenta: string) => `borrador:${formulario}:${cuenta}`;

/** Deja solo campos con nombre válido y valores razonables. */
function sanear(campos: unknown): Campos | null {
  if (!campos || typeof campos !== "object" || Array.isArray(campos)) return null;
  const limpio: Campos = {};
  let n = 0;
  for (const [k, v] of Object.entries(campos)) {
    if (!NOMBRE.test(k) || PROHIBIDOS.has(k)) continue;
    if (typeof v === "boolean") limpio[k] = v;
    else if (typeof v === "string") limpio[k] = v.slice(0, MAX_LARGO);
    else continue;
    if (++n >= MAX_CAMPOS) break;
  }
  return limpio;
}

export function serializarBorrador(campos: Campos, ahora = Date.now()): string {
  return JSON.stringify({ v: 1, t: ahora, campos: sanear(campos) ?? {} });
}

/** Lee un borrador guardado. Devuelve null si no hay, está dañado o venció. */
export function leerBorrador(texto: string | null | undefined, ahora = Date.now()): Campos | null {
  if (!texto) return null;
  let datos: unknown;
  try {
    datos = JSON.parse(texto);
  } catch {
    return null;
  }
  if (!datos || typeof datos !== "object") return null;
  const { v, t, campos } = datos as { v?: unknown; t?: unknown; campos?: unknown };
  if (v !== 1 || typeof t !== "number" || !Number.isFinite(t)) return null;
  if (t > ahora + 60_000 || ahora - t > DURACION_BORRADOR_MS) return null;
  const c = sanear(campos);
  return c && Object.keys(c).length > 0 ? c : null;
}

/** Campos del borrador cuyo valor es distinto del que trae la página (lo que se recuperaría). */
export function cambiosDelBorrador(borrador: Campos, actuales: Campos): string[] {
  return Object.keys(borrador).filter((k) => k in actuales && borrador[k] !== actuales[k]);
}
