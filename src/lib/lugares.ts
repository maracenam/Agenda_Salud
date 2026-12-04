/**
 * CU-16 Agendas por lugar de atención. Lógica pura que comparten el panel, la reserva y las
 * acciones de servidor. La base de datos vuelve a validar todo (largo, dueña, archivado).
 */

export type Lugar = {
  id: string;
  nombre: string;
  direccion: string | null;
  comuna: string | null;
  indicaciones?: string | null;
  color: number;
  activo?: boolean;
};

export const MAX_LUGARES = 10;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const esUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

/**
 * Colores de los lugares en el panel (clases completas para que Tailwind las incluya).
 * El amarillo queda fuera: es solo para la hora elegida.
 */
export const COLORES_LUGAR = [
  { franja: "border-acento-suave bg-acento-claro text-acento hover:border-acento", punto: "bg-acento", suave: "bg-acento-claro text-acento" },
  { franja: "border-marca-200 bg-marca-100 text-marca-800 hover:border-marca-600", punto: "bg-marca-700", suave: "bg-marca-100 text-marca-800" },
  { franja: "border-[#f5b3c8] bg-rosa-claro text-[#8a1f44] hover:border-rosa", punto: "bg-rosa", suave: "bg-rosa-claro text-[#8a1f44]" },
  { franja: "border-[#f0cfa6] bg-alerta-claro text-alerta hover:border-alerta", punto: "bg-alerta", suave: "bg-alerta-claro text-alerta" },
  { franja: "border-[#a9d2f2] bg-[#dcefff] text-[#14507a] hover:border-[#14507a]", punto: "bg-[#2a74ad]", suave: "bg-[#dcefff] text-[#14507a]" },
  { franja: "border-slate-300 bg-slate-100 text-slate-800 hover:border-slate-500", punto: "bg-slate-600", suave: "bg-slate-100 text-slate-800" },
] as const;

export const colorLugar = (color: number | null | undefined) => COLORES_LUGAR[Math.abs(Number(color) || 0) % COLORES_LUGAR.length];

/** "Irarrázaval 2000, Ñuñoa" o "" si no hay datos. */
export const direccionLugar = (l: Pick<Lugar, "direccion" | "comuna"> | null | undefined) =>
  [l?.direccion, l?.comuna].map((x) => x?.trim()).filter(Boolean).join(", ");

/** Lugares activos, en el orden en que se crearon (el primero es el principal). */
export const activos = <T extends Pick<Lugar, "activo">>(lugares: T[]) => lugares.filter((l) => l.activo !== false);

export type DatosLugar = { nombre: string; direccion: string | null; comuna: string | null; indicaciones: string | null };

const limpio = (v: unknown, max: number) => {
  const t = (typeof v === "string" ? v : "").trim().replace(/\s+/g, " ");
  return t ? t.slice(0, max) : null;
};

/** Valida el formulario de un lugar. El nombre es obligatorio y único entre los activos. */
export function validarLugar(
  entrada: { nombre?: unknown; direccion?: unknown; comuna?: unknown; indicaciones?: unknown },
  otros: { id: string; nombre: string }[] = [],
  id?: string,
): { ok: true; datos: DatosLugar } | { ok: false; error: string; campo: "nombre" | "direccion" | "comuna" | "indicaciones" } {
  const nombre = limpio(entrada.nombre, 200);
  if (!nombre) return { ok: false, error: "Ponle un nombre al lugar, por ejemplo Centro Médico Norte.", campo: "nombre" };
  if (nombre.length > 60) return { ok: false, error: "El nombre del lugar puede tener hasta 60 letras.", campo: "nombre" };
  if (otros.some((o) => o.id !== id && o.nombre.trim().toLowerCase() === nombre.toLowerCase()))
    return { ok: false, error: "Ya tienes un lugar con ese nombre.", campo: "nombre" };
  const direccion = limpio(entrada.direccion, 400);
  if (direccion && direccion.length > 200) return { ok: false, error: "La dirección puede tener hasta 200 letras.", campo: "direccion" };
  const comuna = limpio(entrada.comuna, 200);
  if (comuna && comuna.length > 80) return { ok: false, error: "La comuna puede tener hasta 80 letras.", campo: "comuna" };
  const indicaciones = limpio(entrada.indicaciones, 600);
  if (indicaciones && indicaciones.length > 300) return { ok: false, error: "Las indicaciones pueden tener hasta 300 letras.", campo: "indicaciones" };
  return { ok: true, datos: { nombre, direccion, comuna, indicaciones } };
}

type FranjaConLugar = { dia_semana: number; lugar_id?: string | null };

/** Días de la semana (0 = domingo) en que se atiende en ese lugar. Sin lugar: todos los días con franja. */
export function diasDeLugar(horarios: FranjaConLugar[], lugarId?: string | null): number[] {
  return [...new Set(horarios.filter((h) => !lugarId || h.lugar_id === lugarId).map((h) => h.dia_semana))];
}

/** Solo los lugares activos que tienen al menos una franja: donde de verdad se puede reservar. */
export function lugaresConHorario<T extends Pick<Lugar, "id" | "activo">>(lugares: T[], horarios: FranjaConLugar[]): T[] {
  const usados = new Set(horarios.map((h) => h.lugar_id));
  return activos(lugares).filter((l) => usados.has(l.id));
}

/**
 * Lugar elegido a partir de la URL. Si el pedido no es uno de la lista (o no viene), se usa
 * el preferido (por ejemplo el de la cita que se reprograma) o el primero.
 */
export function elegirLugar<T extends Pick<Lugar, "id">>(lugares: T[], pedido: unknown, preferido?: string | null): T | undefined {
  return lugares.find((l) => l.id === pedido) ?? lugares.find((l) => l.id === preferido) ?? lugares[0];
}

/**
 * Primer día (desde `hoy`, hasta `alcance` días) en que se atiende alguno de `dias`.
 * `diaDe` da el día de la semana de una fecha AAAA-MM-DD y `sumar` suma días.
 */
export function primerDiaConAtencion(
  hoy: string,
  dias: number[],
  diaDe: (f: string) => number,
  sumar: (f: string, n: number) => string,
  alcance = 21,
): string {
  for (let i = 0; i < alcance; i++) {
    const f = sumar(hoy, i);
    if (dias.includes(diaDe(f))) return f;
  }
  return hoy;
}

const DIAS_CORTOS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const ORDEN = [1, 2, 3, 4, 5, 6, 0];

/** [1, 3, 5] → "lun, mié y vie". Lunes a viernes seguidos → "lun a vie". */
export function textoDias(dias: number[]): string {
  const ord = ORDEN.filter((d) => dias.includes(d));
  if (ord.length === 0) return "";
  if (ord.length === 7) return "todos los días";
  // Tramo continuo de 3 o más días (en orden de la semana chilena)
  const idx = ord.map((d) => ORDEN.indexOf(d));
  const continuo = idx.every((v, i) => i === 0 || v === idx[i - 1] + 1);
  if (continuo && ord.length >= 3) return `${DIAS_CORTOS[ord[0]]} a ${DIAS_CORTOS[ord[ord.length - 1]]}`;
  const t = ord.map((d) => DIAS_CORTOS[d]);
  return t.length === 1 ? t[0] : `${t.slice(0, -1).join(", ")} y ${t[t.length - 1]}`;
}

/** Resumen por lugar de lo cobrado en el mes, de mayor a menor. Sin lugar se agrupa aparte. */
export function ingresosPorLugar(cobros: { monto: number; cita: { lugar: { id: string; nombre: string } | null } | null }[]) {
  const mapa = new Map<string, { id: string | null; nombre: string; monto: number; cantidad: number }>();
  for (const c of cobros) {
    const l = c.cita?.lugar ?? null;
    const clave = l?.id ?? "-";
    const fila = mapa.get(clave) ?? { id: l?.id ?? null, nombre: l?.nombre ?? "Sin lugar", monto: 0, cantidad: 0 };
    fila.monto += c.monto;
    fila.cantidad += 1;
    mapa.set(clave, fila);
  }
  return [...mapa.values()].sort((a, b) => b.monto - a.monto || a.nombre.localeCompare(b.nombre));
}
