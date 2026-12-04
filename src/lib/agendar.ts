import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { mensajeError } from "@/lib/errores";
import { validarRut } from "@/lib/rut";

/**
 * CU-12: la profesional agenda una cita para su paciente desde el panel.
 * La paciente puede ser una que ya atiende o una nueva que registra en el momento.
 */

export type DatosPacienteNueva = { nombre: string; email: string | null; telefono: string | null; rut: string | null };

/** Dominio reservado (RFC 2606): las pacientes sin correo nunca reciben emails ni pueden ingresar con él. */
export const DOMINIO_SIN_CORREO = "sin-correo.agendasalud.invalid";

export const correoSinCuenta = (sufijo: string) => `paciente-${sufijo}@${DOMINIO_SIN_CORREO}`;

/** Formato 12.345.678-K a partir de un RUT válido escrito con o sin puntos y guion. */
export function formatearRut(rut: string) {
  const limpio = rut.replace(/[.\-\s]/g, "").toUpperCase();
  const cuerpo = limpio.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${cuerpo}-${limpio.slice(-1)}`;
}

/** Valida los datos de una paciente nueva. Solo el nombre es obligatorio. */
export function validarPacienteNueva(entrada: {
  nombre?: unknown;
  email?: unknown;
  telefono?: unknown;
  rut?: unknown;
}): { ok: true; datos: DatosPacienteNueva } | { ok: false; error: string; campo: "nombre" | "email" | "telefono" | "rut" } {
  const texto = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const nombre = texto(entrada.nombre).replace(/\s+/g, " ");
  const email = texto(entrada.email).toLowerCase();
  const telefono = texto(entrada.telefono);
  const rut = texto(entrada.rut);
  if (nombre.length < 3 || nombre.length > 120) return { ok: false, error: "Escribe el nombre completo de tu paciente.", campo: "nombre" };
  if (email && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || email.endsWith(`@${DOMINIO_SIN_CORREO}`)))
    return { ok: false, error: "Revisa el correo de tu paciente, o déjalo en blanco.", campo: "email" };
  if (telefono && !/^\+?[\d\s()-]{8,20}$/.test(telefono)) return { ok: false, error: "Revisa el teléfono: solo números, con o sin +56.", campo: "telefono" };
  if (rut && !validarRut(rut)) return { ok: false, error: "El RUT no es válido. Revisa el dígito verificador.", campo: "rut" };
  return {
    ok: true,
    datos: { nombre, email: email || null, telefono: telefono || null, rut: rut ? formatearRut(rut) : null },
  };
}

type Resultado = { ok: true; citaId: string; pacienteId: string; nueva: boolean } | { ok: false; error: string; campo?: string };

/**
 * Registra a una paciente nueva con el cliente de servidor (service role). La cuenta queda
 * sin contraseña: si tiene correo, la paciente puede crear su cuenta después con ese mismo
 * correo y verá sus citas. Si no tiene, se usa un correo reservado que nunca recibe nada.
 */
export async function registrarPacienteNueva(
  admin: SupabaseClient,
  profesionalId: string,
  datos: DatosPacienteNueva,
): Promise<{ ok: true; id: string } | { ok: false; error: string; campo?: string }> {
  const { data, error } = await admin.auth.admin.createUser({
    email: datos.email ?? correoSinCuenta(crypto.randomUUID()),
    // Sin correo: la cuenta no se puede reclamar. Con correo: queda sin confirmar, para que
    // solo quien abra ese buzón pueda activarla al registrarse.
    email_confirm: !datos.email,
    user_metadata: { rol: "paciente", nombre: datos.nombre, telefono: datos.telefono ?? "", rut: datos.rut ?? "" },
  });
  if (error || !data.user) {
    // Sin datos de la paciente: solo el tipo de error, para poder diagnosticarlo en los registros.
    console.error("registrar paciente nueva: createUser falló", { nombre: error?.name, codigo: error?.code, estado: error?.status, mensaje: error?.message?.slice(0, 200) });
    if (error?.code === "email_exists" || error?.status === 422)
      return { ok: false, campo: "email", error: "Ese correo ya tiene una cuenta en Agenda Salud. Si ya es tu paciente, búscala en la lista; si no, compártele tu página para que reserve." };
    if (error?.status === 401 || error?.status === 403 || error?.status === 0 || error?.name === "AuthRetryableFetchError")
      return { ok: false, error: "No pudimos registrar a tu paciente: falta configurar el servidor. Avísale a soporte." };
    return { ok: false, error: "No pudimos registrar a tu paciente. Intenta de nuevo." };
  }
  const id = data.user.id;
  const { error: e2 } = await admin
    .from("perfiles")
    .update({ registrado_por: profesionalId, email: datos.email, telefono: datos.telefono, rut: datos.rut })
    .eq("id", id);
  if (e2) {
    console.error("registrar paciente nueva: no se pudo marcar el perfil", { codigo: e2.code, mensaje: e2.message?.slice(0, 200) });
    await admin.auth.admin.deleteUser(id);
    return { ok: false, error: "No pudimos registrar a tu paciente. Intenta de nuevo." };
  }
  return { ok: true, id };
}

export type PrestacionPersonalizada = { nombre: string; duracion: number; precio: number | null; guardar: boolean };

/**
 * Valida una prestación escrita en el momento al agendar. El precio es opcional y acepta
 * "15.000" o "$15000". La duración va de 10 a 240 minutos, como en Prestaciones.
 */
export function validarPrestacionPersonalizada(entrada: {
  nombre?: unknown;
  duracion?: unknown;
  precio?: unknown;
  guardar?: unknown;
}): { ok: true; datos: PrestacionPersonalizada } | { ok: false; error: string; campo: "prest_nombre" | "duracion" | "prest_precio" } {
  const nombre = (typeof entrada.nombre === "string" ? entrada.nombre : "").trim().replace(/\s+/g, " ");
  if (nombre.length < 2 || nombre.length > 120) return { ok: false, error: "Escribe el nombre de la prestación.", campo: "prest_nombre" };
  const duracion = Number(typeof entrada.duracion === "string" || typeof entrada.duracion === "number" ? entrada.duracion : NaN);
  if (!Number.isInteger(duracion) || duracion < 10 || duracion > 240) return { ok: false, error: "La duración debe ser entre 10 y 240 minutos.", campo: "duracion" };
  const precioTxt = typeof entrada.precio === "string" ? entrada.precio.trim() : "";
  let precio: number | null = null;
  if (precioTxt) {
    const limpio = precioTxt.replace(/[$\s.]/g, "").replace(/,00?$/, "");
    if (!/^\d{1,8}$/.test(limpio) || Number(limpio) > 10_000_000) return { ok: false, error: "Revisa el precio: solo números, por ejemplo 25.000.", campo: "prest_precio" };
    precio = Number(limpio);
  }
  const guardar = entrada.guardar === true || entrada.guardar === "on";
  return { ok: true, datos: { nombre, duracion, precio, guardar } };
}

/**
 * Crea la cita con la sesión de la profesional: la función agendar_desde_panel revisa en la
 * base de datos que la paciente sea suya, que la prestación sea suya y que la hora esté libre
 * (en un bloque de su horario o, si es hora libre, sin chocar con otra cita).
 * Si la paciente era nueva y la cita no se pudo crear, se borra su registro para no dejar cuentas sueltas.
 */
export async function agendarCita(args: {
  supabase: SupabaseClient;
  admin: SupabaseClient | null;
  profesionalId: string;
  paciente: { tipo: "existente"; id: string } | { tipo: "nueva"; datos: DatosPacienteNueva };
  /** Id de una prestación de la lista, o una escrita en el momento. */
  servicio: string | PrestacionPersonalizada;
  inicio: string;
  /** Hora escrita a mano: puede quedar fuera del horario, nunca sobre otra cita. */
  horaLibre?: boolean;
  motivo?: string | null;
  /** CU-16: lugar de atención elegido. En un bloque del horario debe ser el de su franja. */
  lugar?: string | null;
}): Promise<Resultado> {
  const { supabase, admin, profesionalId, paciente, servicio, inicio, motivo, horaLibre = false, lugar = null } = args;
  if (!servicio) return { ok: false, error: "Elige una prestación." };
  if (!inicio || Number.isNaN(Date.parse(inicio))) return { ok: false, error: "Elige una hora." };

  let pacienteId: string;
  if (paciente.tipo === "existente") {
    if (!/^[0-9a-f-]{36}$/i.test(paciente.id)) return { ok: false, error: "Elige a tu paciente." };
    pacienteId = paciente.id;
  } else {
    if (!admin) return { ok: false, error: "Falta configurar el servidor para registrar pacientes nuevas. Avísale a soporte." };
    const r = await registrarPacienteNueva(admin, profesionalId, paciente.datos);
    if (!r.ok) return r;
    pacienteId = r.id;
  }

  const prestacion =
    typeof servicio === "string"
      ? { p_servicio: servicio }
      : { p_servicio: null, p_nombre: servicio.nombre, p_duracion: servicio.duracion, p_precio: servicio.precio, p_guardar: servicio.guardar };
  const { data, error } = await supabase.rpc("agendar_desde_panel", {
    p_paciente: pacienteId,
    p_inicio: inicio,
    ...prestacion,
    p_hora_libre: horaLibre,
    p_motivo: motivo ?? null,
    // Sin lugar no se envía el parámetro: así funciona igual con la base antes de migrar.
    ...(lugar ? { p_lugar: lugar } : {}),
  });
  if (error || !data) {
    if (paciente.tipo === "nueva" && admin) await admin.auth.admin.deleteUser(pacienteId);
    return { ok: false, error: mensajeError(error) };
  }
  return { ok: true, citaId: (data as { id: string }).id, pacienteId, nueva: paciente.tipo === "nueva" };
}
