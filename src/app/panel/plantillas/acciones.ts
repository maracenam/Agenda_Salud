"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { mensajeError } from "@/lib/errores";
import { fallo, volver } from "@/lib/redir";
import { requerirProfesional } from "@/lib/sesion";
import {
  actualizarRetirados,
  aFila,
  copiar,
  plantillaDesdeFila,
  predeterminada,
  validarPlantilla,
  type Plantilla,
} from "@/lib/plantillas";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LISTA = "/panel/plantillas";
const COLUMNAS = "id, nombre, descripcion, campos_ficha, campos_atencion, ocultos, retirados, activa";

function refrescar() {
  revalidatePath(LISTA);
  revalidatePath("/panel/pacientes", "layout");
}

async function crear(p: Plantilla, origen: string | null, activar: boolean) {
  const { id, supabase } = await requerirProfesional();
  const { data, error } = await supabase
    .from("plantillas_ficha")
    .insert({ profesional_id: id, origen, ...aFila(p) })
    .select("id")
    .single();
  if (error || !data) return volver(LISTA, "error", mensajeError(error));
  if (activar) {
    const r = await supabase.rpc("activar_plantilla_ficha", { p_plantilla: data.id });
    if (r.error) return volver(LISTA, "error", mensajeError(r.error));
  }
  refrescar();
  redirect(`${LISTA}/${data.id}?ok=${encodeURIComponent(activar ? "Plantilla creada y en uso. Agrega o quita los campos que necesites." : "Plantilla creada. Agrega o quita los campos que necesites.")}`);
}

/** Copia una predeterminada a "Mis plantillas" para personalizarla. */
export async function usarPredeterminada(formData: FormData) {
  const clave = String(formData.get("clave") ?? "");
  const pre = predeterminada(clave);
  if (!pre) return volver(LISTA, "error", "Esa plantilla no existe.");
  await crear(copiar(pre, pre.nombre), pre.clave, formData.get("activar") === "on");
}

/** Plantilla vacía: solo los campos comunes. */
export async function crearEnBlanco() {
  await crear({ nombre: "Mi plantilla", descripcion: "", ficha: [], atencion: [], ocultos: [], retirados: [] }, null, false);
}

/** Duplica una plantilla propia. */
export async function duplicarPlantilla(formData: FormData) {
  const plantilla = String(formData.get("id") ?? "");
  if (!UUID.test(plantilla)) return volver(LISTA, "error", "Plantilla no válida.");
  const { supabase } = await requerirProfesional();
  // La RLS solo devuelve plantillas propias.
  const { data } = await supabase.from("plantillas_ficha").select(COLUMNAS).eq("id", plantilla).maybeSingle();
  if (!data) return volver(LISTA, "error", "Plantilla no encontrada.");
  await crear(copiar(plantillaDesdeFila(data)), null, false);
}

/** Elige la plantilla que se usa en todas las fichas. "predeterminada" vuelve a la de la especialidad. */
export async function activarPlantilla(formData: FormData) {
  const valor = String(formData.get("id") ?? "");
  const plantilla = valor === "predeterminada" ? null : valor;
  if (plantilla !== null && !UUID.test(plantilla)) return volver(LISTA, "error", "Plantilla no válida.");
  const { supabase } = await requerirProfesional();
  const { error } = await supabase.rpc("activar_plantilla_ficha", { p_plantilla: plantilla });
  if (error) return volver(LISTA, "error", mensajeError(error));
  refrescar();
  volver(LISTA, "ok", plantilla ? "Listo. Tus fichas ahora usan esta plantilla." : "Listo. Tus fichas vuelven a la plantilla de tu especialidad.");
}

/** Borra una plantilla propia. Las fichas no pierden nada: los datos viven en cada ficha. */
export async function eliminarPlantilla(formData: FormData) {
  const plantilla = String(formData.get("id") ?? "");
  if (!UUID.test(plantilla)) return volver(LISTA, "error", "Plantilla no válida.");
  const { supabase } = await requerirProfesional();
  const { data, error } = await supabase.from("plantillas_ficha").delete().eq("id", plantilla).select("activa");
  if (error) return volver(LISTA, "error", mensajeError(error));
  if (!data?.length) return volver(LISTA, "error", "Plantilla no encontrada.");
  refrescar();
  volver(LISTA, "ok", data[0].activa ? "Plantilla borrada. Tus fichas vuelven a la plantilla de tu especialidad, sin perder datos." : "Plantilla borrada.");
}

/**
 * Guarda lo que armó el editor. Se llama desde el cliente y devuelve el resultado, para que
 * el editor no pierda lo escrito si algo falla.
 */
export async function guardarPlantilla(plantilla: string, entrada: unknown): Promise<{ ok: string } | { error: string }> {
  if (!UUID.test(plantilla)) return { error: "Plantilla no válida." };
  const v = validarPlantilla(entrada);
  if ("error" in v) return v;
  const { supabase } = await requerirProfesional();
  const { data: antes } = await supabase.from("plantillas_ficha").select(COLUMNAS).eq("id", plantilla).maybeSingle();
  if (!antes) return { error: "Plantilla no encontrada." };
  const retirados = actualizarRetirados(plantillaDesdeFila(antes), v.ok);
  const { error } = await supabase
    .from("plantillas_ficha")
    .update(aFila({ ...v.ok, retirados }))
    .eq("id", plantilla);
  if (error) return fallo(mensajeError(error));
  refrescar();
  revalidatePath(`${LISTA}/${plantilla}`);
  return { ok: antes.activa ? "Guardado. Los cambios ya se ven en las fichas de tus pacientes." : "Guardado." };
}
