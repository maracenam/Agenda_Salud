import "server-only";
import { moduloDe } from "@/lib/especialidades";
import { plantillaDesdeFila, plantillaPorDefecto, type Plantilla } from "@/lib/plantillas";
import type { crearClienteServidor } from "@/lib/supabase/server";

type Cliente = Awaited<ReturnType<typeof crearClienteServidor>>;

export type PlantillaEnUso = Plantilla & {
  /** id de la plantilla propia, o null si usa la predeterminada de su especialidad. */
  id: string | null;
  /** Slug donde se guardan los datos en datos_especialidad (la especialidad de la profesional). */
  slug: string;
};

/**
 * Especialidad y plantilla activa de una profesional. Sin plantilla propia activa (o si la
 * tabla aún no existe en esta base) usa la predeterminada de su especialidad, como antes.
 */
export async function plantillaEnUso(supabase: Cliente, profesionalId: string): Promise<PlantillaEnUso> {
  const [{ data: pro }, { data: fila }] = await Promise.all([
    supabase.from("profesionales").select("especialidad:especialidades(slug)").eq("id", profesionalId).single(),
    supabase
      .from("plantillas_ficha")
      .select("id, nombre, descripcion, campos_ficha, campos_atencion, ocultos, retirados")
      .eq("profesional_id", profesionalId)
      .eq("activa", true)
      .maybeSingle(),
  ]);
  const especialidad = (pro?.especialidad as unknown as { slug: string } | null)?.slug ?? null;
  const porDefecto = plantillaPorDefecto(especialidad);
  // Los datos se siguen guardando bajo el módulo de la especialidad, igual que antes.
  const slug = moduloDe(especialidad).slug;
  if (!fila) return { ...porDefecto, id: null, slug };
  return { ...plantillaDesdeFila(fila), id: fila.id as string, slug };
}
