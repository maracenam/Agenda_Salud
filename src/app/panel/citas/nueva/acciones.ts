"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { agendarCita, validarPacienteNueva, validarPrestacionPersonalizada, type PrestacionPersonalizada } from "@/lib/agendar";
import { avisarCita } from "@/lib/email";
import { fechaISO, instanteChile } from "@/lib/fechas";
import { fallo } from "@/lib/redir";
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
  const elegido = campo("inicio");
  const horaLibre = elegido === "otra";
  const motivo = campo("motivo") || null;
  // CU-16: lugar elegido (si atiende en varios). La base revisa que sea suyo y esté activo.
  const lugar = campo("lugar");
  if (lugar && !UUID.test(lugar)) return fallo("Elige uno de tus lugares de atención.");

  // Prestación de la lista o escrita en el momento (nombre, duración y precio propios).
  let prestacion: string | PrestacionPersonalizada = servicio;
  if (servicio === "otra") {
    const v = validarPrestacionPersonalizada({
      nombre: formData.get("prest_nombre"),
      duracion: formData.get("duracion"),
      precio: formData.get("prest_precio"),
      guardar: formData.get("prest_guardar"),
    });
    if (!v.ok) return fallo(v.error, v.campo === "duracion" ? undefined : v.campo);
    prestacion = v.datos;
  } else if (!UUID.test(servicio)) {
    return fallo("Elige una prestación.");
  }

  // Hora de un bloque, o escrita a mano ("Otra hora"), que se lee en hora de Chile.
  const inicio = horaLibre ? instanteChile(fecha, campo("hora_libre")) : elegido;
  if (!inicio) return fallo("Escribe la hora de inicio, por ejemplo 18:30.", horaLibre ? "hora_libre" : undefined);

  let destinataria: Parameters<typeof agendarCita>[0]["paciente"];
  if (paciente === "nueva") {
    const v = validarPacienteNueva({
      nombre: formData.get("nombre"),
      email: formData.get("email"),
      telefono: formData.get("telefono"),
      rut: formData.get("rut"),
    });
    if (!v.ok) return fallo(v.error, v.campo);
    destinataria = { tipo: "nueva", datos: v.datos };
  } else {
    destinataria = { tipo: "existente", id: paciente };
  }

  const r = await agendarCita({
    supabase,
    admin: paciente === "nueva" ? crearClienteAdmin() : null,
    profesionalId: id,
    paciente: destinataria,
    servicio: prestacion,
    inicio,
    horaLibre,
    motivo,
    lugar: lugar || null,
  });
  if (!r.ok) return fallo(r.error, r.campo ?? (horaLibre && /choca|hora/i.test(r.error) ? "hora_libre" : undefined));

  await avisarCita(supabase, r.citaId, "agendada");
  revalidatePath("/panel");
  revalidatePath("/panel/pacientes");
  if (typeof prestacion !== "string" && prestacion.guardar) revalidatePath("/panel/servicios");
  const ok = "Cita agendada. Si tu paciente tiene correo, le avisamos por email.";
  redirect(`/panel?fecha=${fechaISO(inicio)}&vista=dia&cita=${r.citaId}&ok=${encodeURIComponent(ok)}`);
}
