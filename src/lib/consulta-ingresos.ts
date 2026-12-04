import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { inicioDiaChile } from "@/lib/fechas";
import { esRegimen, rangoMes, type MedioPago, type Prevision, type Regimen } from "@/lib/ingresos";

export type CobroMes = {
  id: string;
  fecha: string;
  medio: MedioPago;
  monto: number;
  folio_bono: string | null;
  boleta_emitida: boolean;
  boleta_numero: string | null;
  regimen: Regimen;
  afecto_iva: boolean;
  paciente: { nombre: string; rut: string | null; prevision: Prevision | null; isapre: string | null } | null;
  cita: { servicio: { nombre: string } | null; lugar: { id: string; nombre: string } | null } | null;
};

/** Cobros de la profesional en el mes (por fecha de la atención, hora de Chile). */
export async function cobrosDelMes(supabase: SupabaseClient, profesionalId: string, mes: string) {
  const r = rangoMes(mes);
  const { data, error } = await supabase
    .from("pagos")
    .select("id, fecha, medio, monto, folio_bono, boleta_emitida, boleta_numero, regimen, afecto_iva, paciente:perfiles(nombre, rut, prevision, isapre), cita:citas(servicio:servicios(nombre), lugar:lugares(id, nombre))")
    .eq("profesional_id", profesionalId)
    .gte("fecha", inicioDiaChile(r.desde).toISOString())
    .lt("fecha", inicioDiaChile(r.hasta).toISOString())
    .order("fecha");
  return { cobros: (data ?? []) as unknown as CobroMes[], error, anio: r.anio };
}

/** Régimen tributario de la profesional (CU-17). Si nunca lo eligió, honorarios. */
export async function regimenDe(supabase: SupabaseClient, profesionalId: string): Promise<{ regimen: Regimen; elegido: boolean }> {
  const { data } = await supabase.from("datos_tributarios").select("regimen").eq("profesional_id", profesionalId).maybeSingle();
  return esRegimen(data?.regimen) ? { regimen: data.regimen, elegido: true } : { regimen: "honorarios", elegido: false };
}
