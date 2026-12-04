/**
 * Semana tipo de la profesional: franjas de atención por día, en minutos desde las 00:00.
 * Lógica pura que comparten el editor arrastrable (cliente) y la acción que guarda (servidor).
 */

/** `lugar` es el id del lugar de atención de la franja (CU-16); sin él va al lugar principal. */
export type Franja = { id: string; dia: number; inicio: number; fin: number; lugar?: string | null };
export type FranjaGuardada = { dia_semana: number; hora_inicio: string; hora_fin: string; lugar_id?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Orden de la semana en Chile: lunes primero, domingo al final. */
export const ORDEN_SEMANA: readonly number[] = [1, 2, 3, 4, 5, 6, 0];
/** Paso al arrastrar y duración mínima de una franja. */
export const PASO = 15;
/** Una franja termina a más tardar a las 23:55 (la columna `time` no guarda 24:00 de forma útil). */
export const FIN_DEL_DIA = 23 * 60 + 55;
export const MAX_FRANJAS = 60;

/** "09:30", "09:30:00" o "9:30" → 570. Cualquier otra cosa → null. */
export function aMinutos(hora: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(String(hora ?? "").trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** 570 → "09:30" */
export function aHora(min: number): string {
  const m = Math.max(0, Math.min(24 * 60 - 1, Math.round(min)));
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export const redondear = (min: number, paso = PASO) => Math.round(min / paso) * paso;

export const seCruzan = (a: { inicio: number; fin: number }, b: { inicio: number; fin: number }) =>
  a.inicio < b.fin && b.inicio < a.fin;

export function ordenar(franjas: Franja[]): Franja[] {
  return [...franjas].sort((a, b) => ORDEN_SEMANA.indexOf(a.dia) - ORDEN_SEMANA.indexOf(b.dia) || a.inicio - b.inicio);
}

export function delDia(franjas: Franja[], dia: number, excepto?: string) {
  return franjas.filter((f) => f.dia === dia && f.id !== excepto).sort((a, b) => a.inicio - b.inicio);
}

/** ¿Cabe la franja en su día sin pisar a otra? */
export function cabe(franjas: Franja[], f: Pick<Franja, "dia" | "inicio" | "fin"> & { id?: string }) {
  return f.inicio >= 0 && f.fin <= FIN_DEL_DIA && f.fin - f.inicio >= PASO && !delDia(franjas, f.dia, f.id).some((o) => seCruzan(o, f));
}

/** Hueco libre que contiene `min` en ese día (entre la franja anterior y la siguiente), o null si cae dentro de una. */
export function hueco(franjas: Franja[], dia: number, min: number, excepto?: string): { desde: number; hasta: number } | null {
  let desde = 0;
  let hasta = FIN_DEL_DIA;
  for (const o of delDia(franjas, dia, excepto)) {
    if (min >= o.inicio && min < o.fin) return null;
    if (o.fin <= min) desde = Math.max(desde, o.fin);
    if (o.inicio > min) hasta = Math.min(hasta, o.inicio);
  }
  return { desde, hasta };
}

/**
 * Franja nueva al arrastrar sobre un día vacío, de `a` a `b` (en cualquier orden).
 * Se ajusta al paso y se recorta contra las franjas vecinas. Un clic sin arrastre crea una hora.
 */
export function franjaNueva(franjas: Franja[], dia: number, a: number, b: number, duracionClic = 60): { inicio: number; fin: number } | null {
  const ancla = Math.max(0, Math.min(FIN_DEL_DIA - PASO, Math.floor(a / PASO) * PASO));
  const h = hueco(franjas, dia, ancla);
  if (!h) return null;
  let inicio: number;
  let fin: number;
  if (Math.abs(b - a) < PASO / 2) {
    inicio = ancla;
    fin = ancla + duracionClic;
  } else if (b >= a) {
    inicio = ancla;
    fin = Math.max(ancla + PASO, Math.ceil(b / PASO) * PASO);
  } else {
    fin = Math.min(FIN_DEL_DIA, ancla + PASO);
    inicio = Math.min(fin - PASO, Math.floor(b / PASO) * PASO);
  }
  const clic = Math.abs(b - a) < PASO / 2;
  inicio = Math.max(inicio, h.desde);
  fin = Math.min(fin, h.hasta);
  if (clic && fin - inicio < duracionClic) {
    // Un clic pegado a la franja siguiente: la hora se corre hacia atrás si hay espacio.
    inicio = Math.max(h.desde, fin - duracionClic);
  }
  return fin - inicio >= PASO ? { inicio, fin } : null;
}

/** Mover la franja `delta` minutos y/o a otro día. Devuelve la franja movida o null si chocaría. */
export function mover(franjas: Franja[], id: string, delta: number, dia?: number): Franja | null {
  const f = franjas.find((x) => x.id === id);
  if (!f) return null;
  const largo = f.fin - f.inicio;
  const inicio = Math.max(0, Math.min(FIN_DEL_DIA - largo, f.inicio + delta));
  const movida = { ...f, dia: dia ?? f.dia, inicio, fin: inicio + largo };
  return cabe(franjas, movida) ? movida : null;
}

/** Estirar o encoger un borde. Se detiene en la franja vecina y respeta la duración mínima. */
export function estirar(franjas: Franja[], id: string, borde: "inicio" | "fin", min: number): Franja | null {
  const f = franjas.find((x) => x.id === id);
  if (!f) return null;
  const vecinas = delDia(franjas, f.dia, id);
  if (borde === "inicio") {
    const tope = Math.max(0, ...vecinas.filter((o) => o.fin <= f.inicio).map((o) => o.fin));
    return { ...f, inicio: Math.max(tope, Math.min(f.fin - PASO, min)) };
  }
  const tope = Math.min(FIN_DEL_DIA, ...vecinas.filter((o) => o.inicio >= f.fin).map((o) => o.inicio));
  return { ...f, fin: Math.min(tope, Math.max(f.inicio + PASO, min)) };
}

/** Reemplaza una franja por su versión editada. */
export const reemplazar = (franjas: Franja[], f: Franja) => franjas.map((x) => (x.id === f.id ? f : x));

/** Copia todas las franjas de un día a otros días, que quedan iguales (lo que tenían se reemplaza). */
export function copiarDia(franjas: Franja[], desde: number, a: number[], nuevoId: () => string): Franja[] {
  const destino = new Set(a.filter((d) => d !== desde));
  const modelo = delDia(franjas, desde);
  return [
    ...franjas.filter((f) => !destino.has(f.dia)),
    ...[...destino].flatMap((dia) => modelo.map((m) => ({ id: nuevoId(), dia, inicio: m.inicio, fin: m.fin, lugar: m.lugar }))),
  ];
}

/** Repite una franja en otros días. Los días donde chocaría se saltan y se informan. */
export function repetir(franjas: Franja[], id: string, dias: number[], nuevoId: () => string): { franjas: Franja[]; saltados: number[] } {
  const f = franjas.find((x) => x.id === id);
  if (!f) return { franjas, saltados: [] };
  const saltados: number[] = [];
  let res = franjas;
  for (const dia of dias) {
    if (dia === f.dia) continue;
    const copia = { id: nuevoId(), dia, inicio: f.inicio, fin: f.fin, lugar: f.lugar };
    if (cabe(res, copia)) res = [...res, copia];
    else saltados.push(dia);
  }
  return { franjas: res, saltados };
}

export const minutosSemana = (franjas: Franja[]) => franjas.reduce((t, f) => t + (f.fin - f.inicio), 0);

/** Minutos de la semana en cada lugar. */
export function minutosPorLugar(franjas: Franja[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const f of franjas) if (f.lugar) m.set(f.lugar, (m.get(f.lugar) ?? 0) + f.fin - f.inicio);
  return m;
}

/** Rango visible de la grilla: de 07 a 21 como mínimo, ampliado a horas enteras para mostrar todas las franjas. */
export function rangoVisible(franjas: Franja[]): { desde: number; hasta: number } {
  const desde = Math.min(7 * 60, ...franjas.map((f) => Math.floor(f.inicio / 60) * 60));
  const hasta = Math.max(21 * 60, ...franjas.map((f) => Math.ceil(f.fin / 60) * 60));
  return { desde, hasta: Math.min(24 * 60, hasta) };
}

export function desdeFilas(filas: { id: string; dia_semana: number; hora_inicio: string; hora_fin: string; lugar_id?: string | null }[]): Franja[] {
  return ordenar(
    filas.map((h) => ({ id: h.id, dia: h.dia_semana, inicio: aMinutos(h.hora_inicio) ?? 0, fin: aMinutos(h.hora_fin) ?? 0, ...(h.lugar_id ? { lugar: h.lugar_id } : {}) })),
  );
}

/** Firma estable de una semana, para saber si hay cambios sin guardar (no depende de ids ni del orden). */
export const firma = (franjas: Pick<Franja, "dia" | "inicio" | "fin" | "lugar">[]) =>
  franjas
    .map((f) => `${f.dia}-${f.inicio}-${f.fin}-${f.lugar ?? ""}`)
    .sort()
    .join("|");

/**
 * Valida lo que llega del navegador antes de guardar. Nunca confiar en el editor: la entrada
 * puede venir armada a mano. Devuelve las filas listas para la base o un mensaje para la persona.
 */
export function validarSemana(entrada: unknown, lugares?: string[]): { filas: FranjaGuardada[] } | { error: string } {
  if (!Array.isArray(entrada)) return { error: "No pudimos leer tus horarios. Recarga la página e inténtalo de nuevo." };
  if (entrada.length > MAX_FRANJAS) return { error: `Puedes tener hasta ${MAX_FRANJAS} franjas en la semana.` };
  const franjas: Franja[] = [];
  for (const [i, e] of entrada.entries()) {
    const o = (e ?? {}) as Record<string, unknown>;
    const dia = Number(o.dia);
    const inicio = typeof o.inicio === "number" ? o.inicio : aMinutos(String(o.inicio ?? ""));
    const fin = typeof o.fin === "number" ? o.fin : aMinutos(String(o.fin ?? ""));
    if (!Number.isInteger(dia) || dia < 0 || dia > 6) return { error: "Una franja tiene un día no válido." };
    if (inicio == null || fin == null || !Number.isInteger(inicio) || !Number.isInteger(fin) || inicio < 0 || fin > FIN_DEL_DIA)
      return { error: "Una franja tiene una hora no válida." };
    if (fin <= inicio) return { error: `La franja de ${aHora(inicio)} termina antes de empezar. Revisa la hora de término.` };
    if (fin - inicio < 5) return { error: "Una franja debe durar al menos 5 minutos." };
    const lugar = o.lugar == null || o.lugar === "" ? null : o.lugar;
    if (lugar !== null && (typeof lugar !== "string" || !UUID.test(lugar))) return { error: "Una franja tiene un lugar no válido." };
    if (lugar !== null && lugares && !lugares.includes(lugar))
      return { error: "Una franja está en un lugar que ya no existe. Recarga la página y vuelve a intentarlo." };
    franjas.push({ id: String(i), dia, inicio, fin, lugar });
  }
  for (const f of franjas) {
    const otra = franjas.find((o) => o.id !== f.id && o.dia === f.dia && seCruzan(o, f));
    if (otra) return { error: "Hay dos franjas del mismo día que se cruzan. Muévelas para que no se toquen." };
  }
  return {
    filas: ordenar(franjas).map((f) => ({
      dia_semana: f.dia,
      hora_inicio: aHora(f.inicio),
      hora_fin: aHora(f.fin),
      ...(f.lugar ? { lugar_id: f.lugar } : {}),
    })),
  };
}
