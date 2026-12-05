import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ElegirHora, type ContextoHoraLibre } from "@/components/elegir-hora";
import { diaSemana, formatoDia, formatoHora, hoyChile, sumarDias } from "@/lib/fechas";
import { Formulario } from "@/components/formulario";

type Props = {
  supabase: SupabaseClient;
  /** Prestación de la lista. Sin ella se usa `duracion` (prestación escrita en el panel). */
  servicioId?: string;
  duracion?: number;
  /** CU-16: solo las horas de este lugar de atención. */
  lugarId?: string;
  /** Panel: ofrecer "Otra hora" y dejar elegir días sin horario. */
  horaLibre?: ContextoHoraLibre;
  formId?: string;
  fecha: string;
  diasConHorario: number[];
  /** Ruta de esta página, para los enlaces de día (se agrega &fecha=) */
  rutaBase: string;
  accion: (formData: FormData) => Promise<unknown>;
  ocultos: Record<string, string>;
  /** Hora que viene marcada (inicio ISO), p. ej. al volver de Ingresar. */
  elegida?: string;
  textoBoton?: string;
  conMotivo?: boolean;
  /** Ejemplo de motivo según la especialidad. */
  ejemploMotivo?: string;
  /** Etiqueta del campo de motivo. */
  etiquetaMotivo?: string;
  /** Campos extra dentro del formulario, antes del motivo (p. ej. datos de una paciente nueva). */
  extra?: React.ReactNode;
};

export async function SelectorBloques({ supabase, servicioId, duracion, lugarId, horaLibre, formId, fecha, diasConHorario, rutaBase, accion, ocultos, elegida, textoBoton = "Confirmar reserva", conMotivo, ejemploMotivo = "Por ejemplo, primera consulta", etiquetaMotivo = "Motivo de consulta, si quieres contarlo", extra }: Props) {
  const hoy = hoyChile();
  const dias = Array.from({ length: 21 }, (_, i) => sumarDias(hoy, i));
  const { data: bloques, error } = await cargarHoras(supabase, { servicioId, duracion, fecha, lugarId });
  const lista = (bloques ?? []) as { inicio: string; fin: string }[];
  const sep = rutaBase.includes("?") ? "&" : "?";
  const hayHoras = !error && (lista.length > 0 || !!horaLibre);

  return (
    <div className="space-y-8">
      <div>
        <p className="mb-3 text-lg font-bold">Día</p>
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pt-1 pb-3 [mask-image:linear-gradient(to_right,#000_90%,transparent)]">
          {dias.map((d) => {
            const atiende = diasConHorario.includes(diaSemana(d));
            const elegible = atiende || !!horaLibre;
            const activo = d === fecha;
            return (
              <Link
                key={d}
                href={`${rutaBase}${sep}fecha=${d}`}
                scroll={false}
                aria-disabled={!elegible}
                aria-current={activo ? "date" : undefined}
                className={`flex min-w-[4.25rem] flex-col items-center rounded-xl border px-2 py-2 text-[13px] font-medium transition-colors ${
                  activo
                    ? "border-marca-700 bg-marca-700 text-white"
                    : atiende
                      ? "border-slate-300 bg-white text-tinta hover:border-marca-600"
                      : elegible
                        ? "border-dashed border-slate-300 bg-slate-50 text-slate-500 hover:border-marca-600 hover:text-tinta"
                        : "pointer-events-none border-transparent bg-slate-100 text-slate-400 line-through decoration-slate-300"
                }`}
              >
                <span className="mayus">{formatoDia(d, { weekday: "short", day: undefined, month: undefined })}</span>
                <span className="cifra text-[24px] leading-tight">{Number(d.slice(8))}</span>
                <span>{formatoDia(d, { month: "short", weekday: undefined, day: undefined })}</span>
              </Link>
            );
          })}
        </div>
      </div>
      <Formulario id={formId} action={accion} className="space-y-6">
        {Object.entries(ocultos).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        {lugarId && <input type="hidden" name="lugar" value={lugarId} />}
        <fieldset>
          <legend className="mb-3 flex w-full flex-wrap items-baseline justify-between gap-2">
            <span className="text-lg font-bold">Hora</span>
            <span className="mayus text-[15px] text-slate-600">{formatoDia(fecha)}</span>
          </legend>
          {error ? (
            <p className="text-[15px] font-medium text-red-800">No se pudieron cargar las horas. Recarga la página o prueba en un momento.</p>
          ) : lista.length === 0 && !horaLibre ? (
            <p className="rounded-lg border border-dashed border-slate-300 px-4 py-5 text-[15px] text-slate-700">No quedan horas este día. Elige otro en la fila de arriba.</p>
          ) : (
            <div key={fecha} className="space-y-3">
              {lista.length === 0 && (
                <p className="text-[15px] text-slate-700">
                  {diasConHorario.includes(diaSemana(fecha)) ? "No quedan horas libres en tu horario este día." : "Este día no tienes horario de atención."} Escribe la hora que acordaste con tu paciente.
                </p>
              )}
              <ElegirHora bloques={lista.map((b) => ({ inicio: b.inicio, etiqueta: formatoHora(b.inicio) }))} horaLibre={horaLibre} elegida={elegida} />
            </div>
          )}
        </fieldset>
        {hayHoras && extra}
        {conMotivo && hayHoras && (
          <div>
            <label className="etiqueta" htmlFor="motivo">{etiquetaMotivo}</label>
            <textarea className="campo" id="motivo" name="motivo" rows={2} maxLength={500} placeholder={ejemploMotivo} />
          </div>
        )}
        {hayHoras && <button className="btn-acento w-full sm:w-auto">{textoBoton}</button>}
      </Formulario>
    </div>
  );
}

/**
 * Horas libres del día. Con la migración de lugares (CU-16) se usan las funciones que filtran por
 * lugar; si la base aún no la tiene (despliegue antes de migrar), se cae a las anteriores.
 */
async function cargarHoras(
  supabase: SupabaseClient,
  { servicioId, duracion, fecha, lugarId }: { servicioId?: string; duracion?: number; fecha: string; lugarId?: string },
) {
  const r = servicioId
    ? await supabase.rpc("horas_disponibles", { p_servicio: servicioId, p_fecha: fecha, p_lugar: lugarId ?? null })
    : await supabase.rpc("horas_libres_panel", { p_fecha: fecha, p_duracion: duracion, p_lugar: lugarId ?? null });
  if (r.error?.code !== "PGRST202") return r;
  return servicioId
    ? await supabase.rpc("bloques_disponibles", { p_servicio: servicioId, p_fecha: fecha })
    : await supabase.rpc("bloques_libres_panel", { p_fecha: fecha, p_duracion: duracion });
}
