"use server";

import { revalidatePath } from "next/cache";
import { avisarCita } from "@/lib/email";
import { mensajeError } from "@/lib/errores";
import { rutaSegura, volver, fallo } from "@/lib/redir";
import { requerirSesion } from "@/lib/sesion";

export async function cancelarCita(formData: FormData) {
  const { supabase } = await requerirSesion();
  const cita = String(formData.get("cita") ?? "");
  const ruta = rutaSegura(formData.get("volver"), "/mis-citas");
  const { error } = await supabase.rpc("cancelar_cita", { p_cita: cita });
  if (error) volver(ruta, "error", mensajeError(error));
  await avisarCita(supabase, cita, "cancelacion");
  revalidatePath(ruta.split("?")[0]);
  volver(ruta, "ok", "La cita fue cancelada y avisamos por email.");
}

export async function reprogramarCita(formData: FormData) {
  const { supabase } = await requerirSesion();
  const cita = String(formData.get("cita") ?? "");
  const inicio = String(formData.get("inicio") ?? "");
  const destino = rutaSegura(formData.get("volver"), "/mis-citas");
  if (!inicio) return fallo("Elige una hora.");
  const { error } = await supabase.rpc("reprogramar_cita", { p_cita: cita, p_inicio: inicio });
  if (error) return fallo(mensajeError(error));
  await avisarCita(supabase, cita, "reprogramacion");
  revalidatePath(destino.split("?")[0]);
  volver(destino, "ok", "La cita cambió de hora y avisamos por email.");
}

/** Ley 20.584: la paciente decide si la colega a quien la derivaron ve el resumen clínico. */
export async function responderResumen(formData: FormData) {
  const { supabase } = await requerirSesion();
  const derivacion = String(formData.get("derivacion") ?? "");
  const autorizar = formData.get("respuesta") === "autorizar";
  const { error } = await supabase.rpc("responder_resumen_derivacion", {
    p_derivacion: /^[0-9a-f-]{36}$/i.test(derivacion) ? derivacion : null,
    p_autorizar: autorizar,
  });
  if (error) volver("/mis-citas", "error", mensajeError(error));
  revalidatePath("/mis-citas");
  volver("/mis-citas", "ok", autorizar ? "Listo. Tu nueva profesional ya puede ver el resumen." : "Listo. El resumen no se compartió y se borró de la derivación.");
}
