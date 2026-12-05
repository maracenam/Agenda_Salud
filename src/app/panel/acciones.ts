"use server";

import { revalidatePath } from "next/cache";
import { avisarDerivacion } from "@/lib/email";
import { mensajeError } from "@/lib/errores";
import { rutaSegura, volver, fallo } from "@/lib/redir";
import { requerirProfesional } from "@/lib/sesion";
import { hoyChile, inicioDiaChile } from "@/lib/fechas";
import { datosDelModulo, leerCampos } from "@/lib/especialidades";
import { plantillaEnUso } from "@/lib/plantilla-activa";
import { admitirPrevios, fusionarDatos, visible, type Oculto } from "@/lib/plantillas";
import { formatoPrecio } from "@/lib/fechas";
import { esMedio, esRegimen, esTratamientoIva, leerMonto, type MedioPago } from "@/lib/ingresos";
import { validarSemana } from "@/lib/semana";
import { esUuid, MAX_LUGARES, validarLugar } from "@/lib/lugares";

const txt = (f: FormData, k: string) => String(f.get(k) ?? "").trim() || null;
const num = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "").trim();
  return v === "" ? null : Number(v);
};

// Perfil profesional ------------------------------------------------------------
export async function guardarPerfil(formData: FormData) {
  const { id, supabase } = await requerirProfesional();
  let publicar = formData.get("publicado") === "on";
  let faltaParaPublicar = false;
  if (publicar) {
    const [{ count: nServ }, { count: nHor }] = await Promise.all([
      supabase.from("servicios").select("id", { count: "exact", head: true }).eq("profesional_id", id).eq("activo", true),
      supabase.from("horarios").select("id", { count: "exact", head: true }).eq("profesional_id", id),
    ]);
    // Sin prestación u horario no se publica, pero lo demás que escribió sí se guarda.
    if (!nServ || !nHor) faltaParaPublicar = true;
  }
  if (faltaParaPublicar) publicar = false;
  const especialidad = num(formData, "especialidad_id");
  const { error } = await supabase
    .from("profesionales")
    .update({
      ...(especialidad && Number.isInteger(especialidad) ? { especialidad_id: especialidad } : {}),
      titulo: txt(formData, "titulo")?.slice(0, 120) ?? null,
      registro_sis: txt(formData, "registro_sis")?.slice(0, 30) ?? null,
      bio: txt(formData, "bio")?.slice(0, 2000) ?? null,
      telefono_consulta: txt(formData, "telefono_consulta")?.slice(0, 30) ?? null,
      horas_min_cambio: Math.min(72, Math.max(0, num(formData, "horas_min_cambio") ?? 2)),
      recibe_bono_fonasa: formData.get("recibe_bono_fonasa") === "on",
      recibe_bono_isapre: formData.get("recibe_bono_isapre") === "on",
      publicado: publicar,
    })
    .eq("id", id);
  if (error) return fallo(mensajeError(error));
  // CU-17: régimen tributario, en su tabla privada.
  const regimen = formData.get("regimen");
  if (regimen != null) {
    if (!esRegimen(regimen)) return fallo("Elige cómo boleteas.", "regimen");
    const r = await supabase.from("datos_tributarios").upsert({ profesional_id: id, regimen }, { onConflict: "profesional_id" });
    if (r.error) return fallo(mensajeError(r.error));
    if (formData.get("reaplicar") === "on") {
      const desde = inicioDiaChile(`${hoyChile().slice(0, 7)}-01`).toISOString();
      const a = await supabase.rpc("reaplicar_regimen", { p_desde: desde });
      if (a.error) return fallo(mensajeError(a.error));
    }
    revalidatePath("/panel/ingresos");
  }
  revalidatePath("/panel", "layout");
  if (faltaParaPublicar) {
    return fallo("Guardamos tu perfil, pero aún no está publicado: para publicar necesitas al menos una prestación activa y un horario de atención.");
  }
  volver("/panel/perfil", "ok", publicar ? "Perfil guardado. Tu página está publicada." : "Perfil guardado.");
}

// Servicios ---------------------------------------------------------------------
export async function guardarServicio(formData: FormData) {
  const { id, supabase } = await requerirProfesional();
  const servicioId = txt(formData, "id");
  const datos = {
    nombre: txt(formData, "nombre") ?? "",
    descripcion: txt(formData, "descripcion"),
    duracion_min: num(formData, "duracion_min") ?? 30,
    precio: num(formData, "precio"),
    activo: formData.get("activo") !== "off",
    // CU-17: solo se toca si el formulario trae el campo (aparece con régimen de empresa).
    ...(formData.has("tratamiento_iva")
      ? { tratamiento_iva: esTratamientoIva(formData.get("tratamiento_iva")) ? String(formData.get("tratamiento_iva")) : null }
      : {}),
  };
  if (!datos.nombre) return fallo("Escribe el nombre de la prestación.", "nombre");
  const { error } = servicioId
    ? await supabase.from("servicios").update(datos).eq("id", servicioId).eq("profesional_id", id)
    : await supabase.from("servicios").insert({ ...datos, profesional_id: id });
  if (error) return fallo(mensajeError(error));
  revalidatePath("/panel/servicios");
  volver("/panel/servicios", "ok", "Prestación guardada.");
}

export async function alternarServicio(formData: FormData) {
  const { id, supabase } = await requerirProfesional();
  const { error } = await supabase
    .from("servicios")
    .update({ activo: formData.get("activo") === "true" })
    .eq("id", String(formData.get("id")))
    .eq("profesional_id", id);
  if (error) volver("/panel/servicios", "error", mensajeError(error));
  revalidatePath("/panel/servicios");
  volver("/panel/servicios", "ok", "Prestación actualizada.");
}

// Horarios y bloqueos -----------------------------------------------------------
/**
 * Guarda la semana tipo completa que armó el editor arrastrable. Se llama desde el cliente
 * y devuelve el resultado en vez de redirigir, para que el editor no pierda su estado.
 */
export async function guardarSemana(franjas: unknown): Promise<{ ok: string } | { error: string }> {
  const { id, supabase } = await requerirProfesional();
  const { data: lugares } = await supabase.from("lugares").select("id").eq("profesional_id", id).eq("activo", true);
  const v = validarSemana(franjas, lugares ? lugares.map((l) => l.id) : undefined);
  if ("error" in v) return v;
  const { error } = await supabase.rpc("guardar_semana", { p_franjas: v.filas });
  if (error?.code === "PGRST202") {
    // La función aún no está en esta base (migración pendiente): guardar por partes.
    const { data: antes } = await supabase.from("horarios").select("dia_semana, hora_inicio, hora_fin").eq("profesional_id", id);
    const borrado = await supabase.from("horarios").delete().eq("profesional_id", id);
    if (borrado.error) return { error: mensajeError(borrado.error) };
    const insercion = v.filas.length ? await supabase.from("horarios").insert(v.filas.map((f) => ({ ...f, profesional_id: id }))) : { error: null };
    if (insercion.error) {
      if (antes?.length) await supabase.from("horarios").insert(antes.map((f) => ({ ...f, profesional_id: id })));
      return { error: "No pudimos guardar tus horarios. Revisa que ninguna franja se cruce con otra." };
    }
  } else if (error) {
    return { error: mensajeError(error) };
  }
  revalidatePath("/panel/horarios");
  revalidatePath("/panel");
  return { ok: v.filas.length ? "Horarios guardados. Las citas ya reservadas se mantienen." : "Guardado. Por ahora no tienes horarios de atención." };
}

// Lugares de atención (CU-16) -------------------------------------------------------
/** Crea o edita un lugar de atención. La base valida de nuevo largo, dueña y nombre único. */
export async function guardarLugar(formData: FormData) {
  const { id, supabase } = await requerirProfesional();
  const lugarId = txt(formData, "lugar");
  if (lugarId && !esUuid(lugarId)) return fallo("Lugar no válido.");
  const { data: actuales } = await supabase.from("lugares").select("id, nombre").eq("profesional_id", id).eq("activo", true);
  const v = validarLugar(
    { nombre: formData.get("nombre"), direccion: formData.get("direccion"), comuna: formData.get("comuna"), indicaciones: formData.get("indicaciones") },
    actuales ?? [],
    lugarId ?? undefined,
  );
  if (!v.ok) return fallo(v.error, v.campo);
  if (!lugarId && (actuales?.length ?? 0) >= MAX_LUGARES) return fallo(`Puedes tener hasta ${MAX_LUGARES} lugares de atención.`);
  const { error } = lugarId
    ? await supabase.from("lugares").update(v.datos).eq("id", lugarId).eq("profesional_id", id)
    : await supabase.from("lugares").insert({ ...v.datos, profesional_id: id });
  if (error) return fallo(error.code === "23505" ? "Ya tienes un lugar con ese nombre." : mensajeError(error), error.code === "23505" ? "nombre" : undefined);
  revalidatePath("/panel", "layout");
  volver("/panel/horarios", "ok", lugarId ? "Lugar guardado." : `Lugar agregado. Ahora elígelo y arrastra sobre la semana para marcar cuándo atiendes ahí.`);
}

/** Archiva un lugar (o lo vuelve a activar). Nunca se borra: las citas pasadas guardan su dirección. */
export async function archivarLugar(formData: FormData) {
  const { id, supabase } = await requerirProfesional();
  const lugarId = String(formData.get("lugar") ?? "");
  const activo = formData.get("activo") === "true";
  if (!esUuid(lugarId)) volver("/panel/horarios", "error", "Lugar no válido.");
  const { error } = await supabase.from("lugares").update({ activo }).eq("id", lugarId).eq("profesional_id", id);
  if (error) volver("/panel/horarios", "error", error.code === "23505" ? "Ya tienes otro lugar activo con ese nombre. Cámbiale el nombre antes de reactivarlo." : mensajeError(error));
  revalidatePath("/panel", "layout");
  volver("/panel/horarios", "ok", activo ? "Lugar reactivado." : "Lugar archivado. Ya no aparece al reservar.");
}

export async function agregarBloqueo(formData: FormData) {
  const { id, supabase } = await requerirProfesional();
  const desde = String(formData.get("desde") ?? "");
  const hasta = String(formData.get("hasta") ?? "") || desde;
  if (!desde || hasta < desde) volver("/panel/horarios", "error", "Revisa las fechas del bloqueo.");
  // Días completos, de 00:00 de "desde" a 00:00 del día siguiente a "hasta", hora de Chile
  const [a, m, d] = hasta.split("-").map(Number);
  const siguiente = new Date(Date.UTC(a, m - 1, d + 1)).toISOString().slice(0, 10);
  const { error } = await supabase.from("bloqueos").insert({
    profesional_id: id,
    inicio: inicioDiaChile(desde).toISOString(),
    fin: inicioDiaChile(siguiente).toISOString(),
    motivo: txt(formData, "motivo"),
  });
  if (error) volver("/panel/horarios", "error", mensajeError(error));
  revalidatePath("/panel/horarios");
  volver("/panel/horarios", "ok", "Días bloqueados. Las citas ya reservadas esos días no se cancelan solas: revísalas en tu agenda.");
}

export async function eliminarBloqueo(formData: FormData) {
  const { id, supabase } = await requerirProfesional();
  await supabase.from("bloqueos").delete().eq("id", String(formData.get("id"))).eq("profesional_id", id);
  revalidatePath("/panel/horarios");
  volver("/panel/horarios", "ok", "Bloqueo eliminado.");
}

// Agenda ------------------------------------------------------------------------
export async function marcarCita(formData: FormData) {
  const { supabase } = await requerirProfesional();
  const ruta = rutaSegura(formData.get("volver"), "/panel");
  const estado = String(formData.get("estado"));
  const { error } = await supabase.rpc("marcar_cita", { p_cita: String(formData.get("cita")), p_estado: estado });
  if (error) volver(ruta, "error", mensajeError(error));
  revalidatePath("/panel");
  volver(ruta, "ok", estado === "completada" ? "Cita marcada como atendida." : estado === "no_asistio" ? "Cita marcada como inasistencia." : "Cita actualizada.");
}

// Pagos (CU-13) -----------------------------------------------------------------
/** Atendida y cobrada en un toque. Con "sin_cobro" solo la marca como atendida. */
export async function atenderYCobrar(formData: FormData) {
  const { supabase } = await requerirProfesional();
  const ruta = rutaSegura(formData.get("volver"), "/panel");
  const cita = String(formData.get("cita") ?? "");
  if (!UUID.test(cita)) return fallo("Cita no válida.");
  if (formData.get("sin_cobro") === "1") {
    const { error } = await supabase.rpc("marcar_cita", { p_cita: cita, p_estado: "completada" });
    if (error) return fallo(mensajeError(error));
    revalidatePath("/panel", "layout");
    volver(ruta, "ok", "Cita marcada como atendida, sin cobro registrado.");
  }
  const leido = leerCobro(formData, "");
  if ("error" in leido) return fallo(leido.error);
  const { error } = await supabase.rpc("registrar_pago", { p_cita: cita, ...leido });
  if (error) return fallo(mensajeError(error));
  revalidatePath("/panel", "layout");
  volver(ruta, "ok", `Atendida. Cobro de ${formatoPrecio(leido.p_monto)} registrado.`);
}

function leerCobro(f: FormData, sufijo: string): { error: string } | { p_medio: MedioPago; p_monto: number; p_folio: string | null } {
  const medio = String(f.get(`medio${sufijo}`) ?? "");
  const monto = leerMonto(f.get(`monto${sufijo}`));
  if (!esMedio(medio)) return { error: "Elige el medio de pago." };
  if (monto == null) return { error: "Revisa el monto cobrado: solo números, sin decimales." };
  const folio = txt(f, `folio${sufijo}`)?.slice(0, 40) ?? null;
  return { p_medio: medio, p_monto: monto, p_folio: folio };
}

/** Cierre del día: confirma de una vez todas las citas que ya pasaron. */
export async function cerrarDia(formData: FormData) {
  const { supabase } = await requerirProfesional();
  const ruta = rutaSegura(formData.get("volver"), "/panel/cierre");
  const ids = formData.getAll("cita").map(String).filter((c) => UUID.test(c)).slice(0, 60);
  let atendidas = 0;
  let ausentes = 0;
  const fallas: string[] = [];
  for (const id of ids) {
    const estado = String(formData.get(`estado_${id}`) ?? "");
    if (estado === "no_asistio") {
      const { error } = await supabase.rpc("marcar_cita", { p_cita: id, p_estado: "no_asistio" });
      if (error) fallas.push(mensajeError(error));
      else ausentes++;
    } else if (estado === "atendida") {
      const leido = leerCobro(formData, `_${id}`);
      if ("error" in leido) {
        fallas.push(leido.error);
        continue;
      }
      const { error } = await supabase.rpc("registrar_pago", { p_cita: id, ...leido });
      if (error) fallas.push(mensajeError(error));
      else atendidas++;
    }
  }
  revalidatePath("/panel", "layout");
  if (fallas.length) return fallo(`${atendidas + ausentes} citas cerradas. ${fallas.length} no se pudieron guardar: ${fallas[0]}`);
  volver(ruta, "ok", `Día cerrado: ${atendidas} ${atendidas === 1 ? "atendida" : "atendidas"} y ${ausentes} sin asistir.`);
}

/** Marca cobros como "boleta emitida" (o lo deshace). */
export async function marcarBoletas(formData: FormData) {
  const { supabase } = await requerirProfesional();
  const ruta = rutaSegura(formData.get("volver"), "/panel/ingresos");
  const pagos = formData.getAll("pago").map(String).filter((p) => UUID.test(p)).slice(0, 500);
  const emitida = formData.get("emitida") !== "false";
  if (pagos.length === 0) volver(ruta, "error", "Elige al menos una atención.");
  const { data, error } = await supabase.rpc("marcar_boletas", {
    p_pagos: pagos,
    p_emitida: emitida,
    p_numero: txt(formData, "numero")?.slice(0, 20) ?? null,
  });
  if (error) volver(ruta, "error", mensajeError(error));
  revalidatePath("/panel/ingresos");
  const n = Number(data ?? 0);
  volver(ruta, "ok", emitida ? `${n} ${n === 1 ? "atención quedó" : "atenciones quedaron"} con boleta emitida.` : "Marca de boleta quitada.");
}

// Fichas y atenciones (CU-07, CU-08) ---------------------------------------------
const UUID =/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function guardarFicha(formData: FormData) {
  const { id, supabase } = await requerirProfesional();
  const paciente = String(formData.get("paciente") ?? "");
  if (!UUID.test(paciente)) return fallo("Paciente no válido.");
  const ruta = `/panel/pacientes/${paciente}`;
  const plantilla = await plantillaEnUso(supabase, id);

  // Se conservan los datos de otros módulos (por ejemplo, si cambió de especialidad) y los
  // de campos que la plantilla ya no muestra: quitar un campo nunca borra lo escrito.
  const { data: actual } = await supabase
    .from("fichas")
    .select("datos_especialidad")
    .eq("profesional_id", id)
    .eq("paciente_id", paciente)
    .maybeSingle();
  const previos = (actual?.datos_especialidad ?? {}) as Record<string, unknown>;
  const anteriores = datosDelModulo(previos, plantilla.slug);
  const leido = leerCampos(admitirPrevios(plantilla.ficha, anteriores), formData, "esp_");
  if ("error" in leido) return fallo(leido.error);
  const delModulo = fusionarDatos(anteriores, plantilla.ficha, leido.datos);
  // Los campos comunes ocultos en la plantilla no vienen en el formulario: no se tocan.
  const comun = (clave: string, largo: number) =>
    visible(plantilla, `ficha.${clave}` as Oculto) ? { [clave]: txt(formData, clave)?.slice(0, largo) ?? null } : {};
  const datos = {
    ...comun("antecedentes", 4000),
    alergias: txt(formData, "alergias")?.slice(0, 1000) ?? null,
    ...comun("medicamentos", 1000),
    ...comun("diagnostico", 4000),
    ...comun("tratamiento", 4000),
    ...comun("observaciones", 4000),
    datos_especialidad: { ...previos, [plantilla.slug]: delModulo },
  };
  const { error } = await supabase
    .from("fichas")
    .upsert({ profesional_id: id, paciente_id: paciente, ...datos }, { onConflict: "profesional_id,paciente_id" });
  if (error) return fallo(mensajeError(error));
  revalidatePath(ruta);
  volver(ruta, "ok", "Ficha guardada.");
}

export async function registrarAtencion(formData: FormData) {
  const { id, supabase } = await requerirProfesional();
  const paciente = String(formData.get("paciente") ?? "");
  if (!UUID.test(paciente)) return fallo("Paciente no válido.");
  const ruta = `/panel/pacientes/${paciente}`;
  const plantilla = await plantillaEnUso(supabase, id);
  const leido = leerCampos(plantilla.atencion, formData, "at_");
  if ("error" in leido) return fallo(leido.error);

  // La cita, si viene, debe ser de esta profesional y de esta paciente.
  const citaId = txt(formData, "cita");
  if (citaId) {
    const { data: cita } = await supabase
      .from("citas")
      .select("id")
      .eq("id", UUID.test(citaId) ? citaId : "00000000-0000-0000-0000-000000000000")
      .eq("profesional_id", id)
      .eq("paciente_id", paciente)
      .maybeSingle();
    if (!cita) return fallo("La cita no corresponde a esta paciente.");
  }

  // La ficha debe existir: se crea vacía si hace falta
  let { data: ficha } = await supabase.from("fichas").select("id").eq("profesional_id", id).eq("paciente_id", paciente).maybeSingle();
  if (!ficha) {
    const r = await supabase.from("fichas").insert({ profesional_id: id, paciente_id: paciente }).select("id").single();
    if (r.error) return fallo(mensajeError(r.error));
    ficha = r.data;
  }
  const { error } = await supabase.from("atenciones").insert({
    ficha_id: ficha!.id,
    profesional_id: id,
    paciente_id: paciente,
    cita_id: citaId,
    motivo: txt(formData, "motivo")?.slice(0, 300) ?? null,
    diagnostico: txt(formData, "diagnostico")?.slice(0, 4000) ?? null,
    indicaciones: txt(formData, "indicaciones")?.slice(0, 4000) ?? null,
    notas: txt(formData, "notas")?.slice(0, 8000) ?? null,
    datos_especialidad: Object.keys(leido.datos).length ? { [plantilla.slug]: leido.datos } : {},
  });
  if (error) return fallo(mensajeError(error));
  if (citaId) await supabase.rpc("marcar_cita", { p_cita: citaId, p_estado: "completada" });
  revalidatePath(ruta);
  revalidatePath("/panel");
  volver(ruta, "ok", "Atención registrada en el historial.");
}

// Derivaciones (CU-11) ----------------------------------------------------------
export async function derivarPaciente(formData: FormData) {
  const { supabase } = await requerirProfesional();
  const paciente = String(formData.get("paciente") ?? "");
  if (!UUID.test(paciente)) return fallo("Paciente no válido.");
  const ruta = `/panel/pacientes/${paciente}`;
  const destino = String(formData.get("a_profesional") ?? "");
  const motivo = txt(formData, "motivo_derivacion");
  if (!UUID.test(destino)) return fallo("Elige a la colega a quien derivas.", "a_profesional");
  if (!motivo || motivo.length < 3) return fallo("Escribe el motivo de la derivación.", "motivo_derivacion");
  const resumen = formData.get("compartir") === "on" ? txt(formData, "resumen") : null;
  const { data, error } = await supabase.rpc("derivar_paciente", {
    p_paciente: paciente,
    p_a_profesional: destino,
    p_motivo: motivo.slice(0, 1000),
    p_resumen: resumen?.slice(0, 4000) ?? null,
  });
  if (error || !data) return fallo(mensajeError(error));
  const derivacion = (data as { id: string }).id;
  await avisarDerivacion(supabase, derivacion);
  revalidatePath("/panel/derivaciones");
  volver(ruta, "ok", "Derivación enviada. Avisamos por email a la paciente y a tu colega.");
}

export async function responderDerivacion(formData: FormData) {
  const { supabase } = await requerirProfesional();
  const id = String(formData.get("derivacion") ?? "");
  const aceptar = formData.get("respuesta") === "aceptar";
  const { error } = await supabase.rpc("responder_derivacion", { p_derivacion: UUID.test(id) ? id : null, p_aceptar: aceptar });
  if (error) volver("/panel/derivaciones", "error", mensajeError(error));
  revalidatePath("/panel/derivaciones");
  volver("/panel/derivaciones", "ok", aceptar ? "Derivación aceptada. La paciente ya puede reservar contigo." : "Derivación rechazada.");
}
