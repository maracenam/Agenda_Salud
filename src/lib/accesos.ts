/**
 * Ley 20.584: registro de accesos a la ficha clínica y permisos a terceros.
 * Funciones puras para mostrar lo que devuelven accesos_ficha() y fichas_visibles().
 */

export type Como = "profesional" | "titular" | "tercero" | "colega";
export type Accion =
  | "lectura" | "creacion" | "edicion" | "registro_atencion"
  | "autorizar" | "aceptar" | "revocar"
  | "lectura_resumen" | "autorizar_resumen" | "rechazar_resumen";

export type Acceso = {
  en: string;
  accion: Accion;
  como: Como;
  actor_id: string | null;
  actor_nombre: string;
  ficha_id: string | null;
  profesional_id: string | null;
  profesional_nombre: string | null;
  detalle: string | null;
};

const VERBOS: Record<Accion, string> = {
  lectura: "Abrió la ficha",
  creacion: "Creó la ficha",
  edicion: "Editó la ficha",
  registro_atencion: "Registró una atención",
  autorizar: "Dio permiso",
  aceptar: "Aceptó el permiso",
  revocar: "Quitó el permiso",
  lectura_resumen: "Leyó el resumen de derivación",
  autorizar_resumen: "Dejó ver el resumen de derivación",
  rechazar_resumen: "No compartió el resumen de derivación",
};

/** Acciones sobre permisos: no se refieren a una ficha en particular. */
export const SOBRE_PERMISOS: Accion[] = ["autorizar", "aceptar", "revocar", "autorizar_resumen", "rechazar_resumen"];

const CALIDAD: Record<Como, string> = {
  profesional: "Profesional tratante",
  titular: "Paciente",
  tercero: "Persona autorizada",
  colega: "Colega a quien te derivaron",
};

/** Qué pasó, en palabras de la paciente. */
export function describirAcceso(a: Pick<Acceso, "accion" | "detalle">): string {
  const verbo = VERBOS[a.accion] ?? "Acceso";
  if ((a.accion === "autorizar" || a.accion === "revocar" || a.accion === "autorizar_resumen" || a.accion === "rechazar_resumen") && a.detalle)
    return `${verbo} a ${a.detalle}`;
  return verbo;
}

/** Quién, y en calidad de qué. Quien mira se ve como "Tú". */
export function quienAccedio(a: Pick<Acceso, "actor_id" | "actor_nombre" | "como">, yo: string): { nombre: string; calidad: string } {
  return { nombre: a.actor_id === yo ? "Tú" : a.actor_nombre, calidad: CALIDAD[a.como] ?? "" };
}

/** Un acceso de alguien distinto de la profesional tratante y la titular merece destacarse. */
export const esDeTercero = (a: Pick<Acceso, "como">) => a.como === "tercero" || a.como === "colega";

export type Autorizacion = {
  id: string;
  nombre: string;
  email: string;
  relacion: string | null;
  profesional_id: string | null;
  invitacion_vence: string;
  aceptada_en: string | null;
  revocada_en: string | null;
};

export type EstadoAutorizacion = "activa" | "pendiente" | "vencida" | "revocada";

export function estadoAutorizacion(a: Pick<Autorizacion, "aceptada_en" | "revocada_en" | "invitacion_vence">, ahora: number): EstadoAutorizacion {
  if (a.revocada_en) return "revocada";
  if (a.aceptada_en) return "activa";
  return new Date(a.invitacion_vence).getTime() < ahora ? "vencida" : "pendiente";
}

const CORREO = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Valida el formulario para autorizar a un tercero. */
export function validarAutorizacion(e: { nombre: string; email: string; relacion: string; alcance: string }):
  | { ok: { nombre: string; email: string; relacion: string | null; profesional: string | null } }
  | { error: string; campo: string } {
  const nombre = e.nombre.trim();
  const email = e.email.trim().toLowerCase();
  const relacion = e.relacion.trim();
  if (nombre.length < 2) return { error: "Escribe el nombre de la persona.", campo: "nombre" };
  if (nombre.length > 120) return { error: "El nombre es demasiado largo.", campo: "nombre" };
  if (!CORREO.test(email) || email.length > 254) return { error: "Escribe un correo válido.", campo: "email" };
  if (relacion.length > 60) return { error: "La relación es demasiado larga.", campo: "relacion" };
  const alcance = e.alcance.trim();
  if (alcance && alcance !== "todas" && !/^[0-9a-f-]{36}$/i.test(alcance)) return { error: "Elige qué ficha compartes.", campo: "alcance" };
  return { ok: { nombre, email, relacion: relacion || null, profesional: alcance && alcance !== "todas" ? alcance : null } };
}

/** El enlace de invitación: 64 caracteres hexadecimales. */
export const esToken = (t: unknown): t is string => typeof t === "string" && /^[0-9a-f]{64}$/.test(t);
