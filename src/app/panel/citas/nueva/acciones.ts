"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { agendarCita, validarPacienteNueva } from "@/lib/agendar";
import { avisarCita } from "@/lib/email";
import { esFechaValida, fechaISO } from "@/lib/fechas";
import { volver } from "@/lib/redir";
import { requerirProfesional } from "@/lib/sesion";
import { crearClienteAdmin } from "@/lib/supabase/admin";

const UUID = /^[0-9a-f-]{36}$/i;

/** CU-12: la profesional agenda una hora para su paciente (existente o nueva). */
export async function agendarDesdePanel(formData: FormData) {
  const { id, supabase } = await requerirProfesional();
  const campo = (k: string) => String(formData.get(k) ?? "").trim();
  const paciente = campo("paciente");
  const servicio = campo("servicio");
  const fecha = campo("fecha");
  const inicio = campo("inicio");
  const motivo = campo("motivo") || null;

  // Solo parámetros conocidos vuelven a la URL: nunca datos personales de la paciente.
  const params = new URLSearchParams();
  if (paciente === "nueva" || UUID.test(paciente)) params.set("paciente", paciente);
  if (UUID.test(servicio)) params.set("servicio", servicio);
  if (esFechaValida(fecha)) params.set("fecha", fecha);
  const ruta = `/panel/citas/nueva?${params}`;

  let destinataria: Parameters<typeof agendarCita>[0]["paciente"];
  if (paciente === "nueva") {
    const v = validarPacienteNueva({
      nombre: formData.get("nombre"),
      email: formData.get("email"),
      telefono: formData.get("telefono"),
      rut: formData.get("rut"),
    });
    if (!v.ok) volver(ruta, "error", v.error);
    destinataria = { tipo: "nueva", datos: v.datos };
  } else {
    destinataria = { tipo: "existente", id: paciente };
  }

  const r = await agendarCita({
    supabase,
    admin: paciente === "nueva" ? crearClienteAdmin() : null,
    profesionalId: id,
    paciente: destinataria,
    servicio,
    inicio,
    motivo,
  });
  if (!r.ok) volver(ruta, "error", r.error);

  after(() => avisarCita(supabase, r.citaId, "agendada"));
  revalidatePath("/panel");
  revalidatePath("/panel/pacientes");
  const ok = "Cita agendada. Si tu paciente tiene correo, le avisamos por email.";
  redirect(`/panel?fecha=${fechaISO(inicio)}&vista=dia&cita=${r.citaId}&ok=${encodeURIComponent(ok)}`);
}
