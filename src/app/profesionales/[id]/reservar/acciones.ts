"use server";

import { redirect } from "next/navigation";
import { avisarCita } from "@/lib/email";
import { mensajeError } from "@/lib/errores";
import { fallo } from "@/lib/redir";
import { obtenerSesion } from "@/lib/sesion";
import { esPrevision } from "@/lib/ingresos";
import { esUuid } from "@/lib/lugares";

export async function reservar(formData: FormData) {
  const servicio = String(formData.get("servicio") ?? "");
  const profesional = String(formData.get("profesional") ?? "");
  const fecha = String(formData.get("fecha") ?? "");
  const inicio = String(formData.get("inicio") ?? "");
  const motivo = String(formData.get("motivo") ?? "").trim() || null;
  const lugar = String(formData.get("lugar") ?? "");
  const ruta = `/profesionales/${profesional}/reservar?servicio=${servicio}&fecha=${fecha}${esUuid(lugar) ? `&lugar=${lugar}` : ""}`;

  const sesion = await obtenerSesion();
  // Sin sesión, la hora elegida viaja en la ruta para que siga marcada al volver de Ingresar o Crear cuenta.
  if (!sesion) redirect(`/ingresar?siguiente=${encodeURIComponent(inicio ? `${ruta}&hora=${encodeURIComponent(inicio)}` : ruta)}`);
  if (!inicio) return fallo("Elige una hora.");

  const { data, error } = await sesion.supabase.rpc("reservar_cita", {
    p_servicio: servicio,
    p_inicio: inicio,
    p_motivo: motivo,
  });
  if (error || !data) return fallo(mensajeError(error));

  // La previsión queda en el perfil de la paciente: sirve para proponer el bono al cobrar.
  const prevision = formData.get("prevision");
  if (esPrevision(prevision) && prevision !== sesion.perfil.prevision) {
    await sesion.supabase.from("perfiles").update({ prevision, ...(prevision !== "isapre" ? { isapre: null } : {}) }).eq("id", sesion.id);
  }

  const citaId = (data as { id: string }).id;
  await avisarCita(sesion.supabase, citaId, "confirmacion");
  redirect(`/mis-citas?ok=${encodeURIComponent("¡Listo! Tu hora quedó reservada. Te enviamos la confirmación por email.")}`);
}
