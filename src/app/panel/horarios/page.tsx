import { Aviso } from "@/components/aviso";
import { formatoFechaCorta, hoyChile } from "@/lib/fechas";
import { desdeFilas } from "@/lib/semana";
import { requerirProfesional } from "@/lib/sesion";
import { agregarBloqueo, eliminarBloqueo } from "../acciones";
import { EditorSemana } from "./editor-semana";

export const metadata = { title: "Horarios" };

export default async function Horarios({ searchParams }: PageProps<"/panel/horarios">) {
  const sp = await searchParams;
  const { id, supabase } = await requerirProfesional();
  const [{ data: horarios }, { data: bloqueos }] = await Promise.all([
    supabase.from("horarios").select("*").eq("profesional_id", id).order("hora_inicio"),
    supabase.from("bloqueos").select("*").eq("profesional_id", id).gte("fin", new Date().toISOString()).order("inicio"),
  ]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="titulo">Horarios de atención</h1>
        <p className="mt-1 max-w-[62ch] text-[15px] text-slate-600">
          Arrastra sobre la semana para marcar cuándo atiendes. Un día puede tener varias franjas, por ejemplo mañana y tarde.
        </p>
      </div>
      <Aviso error={sp.error} ok={sp.ok} />

      <EditorSemana iniciales={desdeFilas(horarios ?? [])} />

      <section>
        <h2 className="subtitulo">Vacaciones y días bloqueados</h2>
        <p className="mt-1 text-[15px] text-slate-600">En esos días nadie podrá reservar. Las citas que ya existan no se tocan.</p>
        <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {(bloqueos ?? []).length > 0 && (
            <ul className="divide-y divide-slate-200 border-b border-slate-200">
              {bloqueos!.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <div>
                    <p className="font-semibold">
                      <span className="mayus">{formatoFechaCorta(b.inicio)}</span> al {formatoFechaCorta(new Date(new Date(b.fin).getTime() - 1))}
                    </p>
                    {b.motivo && <p className="text-sm text-slate-600">{b.motivo}</p>}
                  </div>
                  <form action={eliminarBloqueo}>
                    <input type="hidden" name="id" value={b.id} />
                    <button className="btn-peligro">Quitar</button>
                  </form>
                </li>
              ))}
            </ul>
          )}
          <form action={agregarBloqueo} className="grid gap-3 bg-slate-50 p-5 sm:grid-cols-[1fr_1fr_2fr_auto] sm:items-end">
            <div>
              <label className="etiqueta" htmlFor="desde">Desde</label>
              <input className="campo" id="desde" name="desde" type="date" required min={hoyChile()} />
            </div>
            <div>
              <label className="etiqueta" htmlFor="hasta">Hasta</label>
              <input className="campo" id="hasta" name="hasta" type="date" min={hoyChile()} />
            </div>
            <div>
              <label className="etiqueta" htmlFor="motivo">Motivo, solo lo ves tú</label>
              <input className="campo" id="motivo" name="motivo" placeholder="Vacaciones, congreso" />
            </div>
            <button className="btn">Bloquear días</button>
          </form>
        </div>
      </section>
    </div>
  );
}
