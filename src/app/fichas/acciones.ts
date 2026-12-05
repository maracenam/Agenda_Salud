"use server";

import { revalidatePath } from "next/cache";
import { avisarAutorizacion } from "@/lib/email";
import { mensajeError } from "@/lib/errores";
import { fallo, volver } from "@/lib/redir";
import { requerirSesion } from "@/lib/sesion";
import { esToken, validarAutorizacion } from "@/lib/accesos";

const RUTA = "/fichas";
const UUID = /^[0-9a-f-]{36}$/i;
const leer = (f: FormData, k: string) => String(f.get(k) ?? "");

/** Ley 20.584: la paciente autoriza a un tercero a ver su ficha. Le llega una invitación por correo. */
export async function autorizarTercero(formData: FormData) {
  const { supabase, perfil } = await requerirSesion();
  const v = validarAutorizacion({
    nombre: leer(formData, "nombre"),
    email: leer(formData, "email"),
    relacion: leer(formData, "relacion"),
    alcance: leer(formData, "alcance"),
  });
  if ("error" in v) return fallo(v.error, v.campo);
  const { data, error } = await supabase.rpc("autorizar_tercero", {
    p_nombre: v.ok.nombre,
    p_email: v.ok.email,
    p_relacion: v.ok.relacion,
    p_profesional: v.ok.profesional,
  });
  if (error || !data) return fallo(mensajeError(error));
  let alcance: string | null = null;
  if (v.ok.profesional) {
    const { data: pro } = await supabase.from("profesionales").select("nombre").eq("id", v.ok.profesional).maybeSingle();
    alcance = pro?.nombre ?? null;
  }
  avisarAutorizacion({ para: v.ok.email, nombre: v.ok.nombre, paciente: perfil.nombre, token: (data as { token: string }).token, alcance });
  revalidatePath(RUTA);
  volver(`${RUTA}#permisos`, "ok", `Listo. Enviamos la invitación a ${v.ok.email}. Podrá ver tu ficha cuando la acepte con ese correo.`);
}

export async function revocarAutorizacion(formData: FormData) {
  const { supabase } = await requerirSesion();
  const id = leer(formData, "autorizacion");
  const { error } = await supabase.rpc("revocar_autorizacion", { p_autorizacion: UUID.test(id) ? id : null });
  if (error) volver(`${RUTA}#permisos`, "error", mensajeError(error));
  revalidatePath(RUTA);
  volver(`${RUTA}#permisos`, "ok", "Permiso quitado. Esa persona ya no puede ver tu ficha.");
}

/** El tercero acepta la invitación desde una cuenta con el correo invitado. */
export async function aceptarAutorizacion(formData: FormData) {
  const { supabase } = await requerirSesion();
  const t = leer(formData, "t");
  if (!esToken(t)) volver("/fichas", "error", "El enlace no es válido.");
  const { data, error } = await supabase.rpc("aceptar_autorizacion", { p_token: t });
  if (error || !data) volver(`/fichas/aceptar?t=${t}`, "error", mensajeError(error));
  revalidatePath(RUTA);
  volver(`${RUTA}#compartidas`, "ok", `Listo. Ya puedes ver la ficha de ${(data as { paciente: string }).paciente}.`);
}
