import Link from "next/link";
import { Aviso } from "@/components/aviso";
import { requerirProfesional } from "@/lib/sesion";
import { plantillaEnUso } from "@/lib/plantilla-activa";
import { LIMITES, nombreEspecialidad, plantillaDesdeFila, plantillaPorDefecto, predeterminadasPara, type Plantilla, type Predeterminada } from "@/lib/plantillas";
import { activarPlantilla, crearEnBlanco, duplicarPlantilla, eliminarPlantilla, usarPredeterminada } from "./acciones";

export const metadata = { title: "Plantillas de ficha" };

const cuenta = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const resumen = (p: Pick<Plantilla, "ficha" | "atencion">) =>
  `${cuenta(p.ficha.length, "campo propio", "campos propios")} en la ficha, ${cuenta(p.atencion.length, "medición", "mediciones")} por atención`;

/** Vista previa de los campos de una plantilla, como etiquetas. */
function Campos({ p }: { p: Pick<Plantilla, "ficha" | "atencion"> }) {
  if (!p.ficha.length && !p.atencion.length)
    return <p className="text-sm text-slate-600">Solo los campos comunes: antecedentes, alergias, diagnóstico, tratamiento y evolución.</p>;
  return (
    <div className="space-y-2">
      {p.ficha.length > 0 && (
        <div>
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Ficha</p>
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {p.ficha.map((c) => <li key={c.clave} className="rounded-md bg-marca-50 px-2 py-0.5 text-sm text-tinta">{c.etiqueta}</li>)}
          </ul>
        </div>
      )}
      {p.atencion.length > 0 && (
        <div>
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Cada atención</p>
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {p.atencion.map((c) => <li key={c.clave} className="rounded-md bg-acento-claro px-2 py-0.5 text-sm text-tinta">{c.etiqueta}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}

function TarjetaPredeterminada({ p, enUso }: { p: Predeterminada; enUso: boolean }) {
  return (
    <li className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5">
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-bold text-tinta">{p.nombre}</h3>
          {enUso && <span className="rounded-full bg-menta px-2.5 py-0.5 text-sm font-semibold text-acento-oscuro">En uso</span>}
        </div>
        <p className="mt-1 text-[15px] text-slate-600">{p.descripcion}</p>
      </div>
      <Campos p={p} />
      <form action={usarPredeterminada} className="mt-auto flex flex-wrap gap-2">
        <input type="hidden" name="clave" value={p.clave} />
        <button className="btn" name="activar" value="on">Usar y personalizar</button>
        <button className="btn-sec">Copiar a mis plantillas</button>
      </form>
    </li>
  );
}

export default async function Plantillas({ searchParams }: PageProps<"/panel/plantillas">) {
  const sp = await searchParams;
  const { id, supabase } = await requerirProfesional();
  const [enUso, { data: filas }, { data: pro }] = await Promise.all([
    plantillaEnUso(supabase, id),
    supabase
      .from("plantillas_ficha")
      .select("id, nombre, descripcion, campos_ficha, campos_atencion, ocultos, retirados, activa, actualizado_en")
      .eq("profesional_id", id)
      .order("creado_en"),
    supabase.from("profesionales").select("especialidad:especialidades(slug)").eq("id", id).single(),
  ]);
  const slug = (pro?.especialidad as unknown as { slug: string } | null)?.slug ?? null;
  const mias = (filas ?? []).map((f) => ({ id: f.id as string, activa: f.activa as boolean, ...plantillaDesdeFila(f) }));
  const { propias, otras } = predeterminadasPara(slug);
  const porEspecialidad = new Map<string, Predeterminada[]>();
  for (const p of otras) porEspecialidad.set(p.especialidad, [...(porEspecialidad.get(p.especialidad) ?? []), p]);
  const lleno = mias.length >= LIMITES.plantillasPorProfesional;

  return (
    <div className="space-y-10">
      <div>
        <h1 className="titulo">Plantillas de ficha</h1>
        <p className="mt-1 max-w-[62ch] text-[15px] text-slate-600">
          Elige qué datos pide la ficha de tus pacientes y qué mides en cada atención. Puedes partir de una plantilla lista, agregar o quitar campos, y cambiar de plantilla cuando quieras: lo ya escrito en las fichas no se borra.
        </p>
      </div>
      <Aviso error={sp.error} ok={sp.ok} />

      <section aria-labelledby="en-uso" className="rounded-xl border-2 border-marca-700 bg-white">
        <div className="flex flex-wrap items-start justify-between gap-4 p-5">
          <div className="min-w-0">
            <p id="en-uso" className="text-sm font-semibold text-marca-800">Tus fichas usan</p>
            <h2 className="mt-0.5 text-xl font-bold text-tinta">{enUso.nombre}</h2>
            <p className="mt-1 text-[15px] text-slate-600">{resumen(enUso)}{enUso.ocultos.length ? `, ${cuenta(enUso.ocultos.length, "campo común oculto", "campos comunes ocultos")}` : ""}.</p>
          </div>
          {enUso.id ? (
            <Link className="btn" href={`/panel/plantillas/${enUso.id}`}>Editar campos</Link>
          ) : (
            <form action={usarPredeterminada}>
              <input type="hidden" name="clave" value={plantillaPorDefecto(slug).clave} />
              <button className="btn" name="activar" value="on" disabled={lleno}>Personalizar esta plantilla</button>
            </form>
          )}
        </div>
        <div className="border-t border-slate-200 px-5 py-4">
          <Campos p={enUso} />
        </div>
      </section>

      <section aria-labelledby="mias" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="mias" className="subtitulo">Mis plantillas</h2>
            <p className="text-sm text-slate-600">{mias.length} de {LIMITES.plantillasPorProfesional}</p>
          </div>
          <form action={crearEnBlanco}>
            <button className="btn-sec" disabled={lleno}>Empezar desde cero</button>
          </form>
        </div>
        {mias.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white px-5 py-6 text-[15px] text-slate-600">
            Todavía no tienes plantillas propias. Copia una de las de abajo o empieza desde cero.
          </p>
        ) : (
          <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
            {mias.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="flex flex-wrap items-center gap-2">
                    <Link className="font-bold text-tinta hover:underline" href={`/panel/plantillas/${p.id}`}>{p.nombre}</Link>
                    {p.activa && <span className="rounded-full bg-menta px-2.5 py-0.5 text-sm font-semibold text-acento-oscuro">En uso</span>}
                  </p>
                  <p className="text-sm text-slate-600">{p.descripcion || resumen(p)}</p>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <Link className="btn-sec" href={`/panel/plantillas/${p.id}`}>Editar</Link>
                  {!p.activa && (
                    <form action={activarPlantilla}>
                      <input type="hidden" name="id" value={p.id} />
                      <button className="btn-sec">Usar</button>
                    </form>
                  )}
                  <form action={duplicarPlantilla}>
                    <input type="hidden" name="id" value={p.id} />
                    <button className="btn-peligro text-tinta hover:bg-marca-50" disabled={lleno}>Duplicar</button>
                  </form>
                  <details className="relative">
                    <summary className="btn-peligro list-none [&::-webkit-details-marker]:hidden">Borrar</summary>
                    <form action={eliminarPlantilla} className="absolute right-0 z-10 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-4 shadow-lg">
                      <input type="hidden" name="id" value={p.id} />
                      <p className="text-sm text-slate-700">¿Borrar “{p.nombre}”? Lo escrito en las fichas no se pierde.</p>
                      <button className="btn mt-3 w-full bg-red-800 hover:bg-red-900">Sí, borrar</button>
                    </form>
                  </details>
                </div>
              </li>
            ))}
          </ul>
        )}
        {enUso.id && (
          <form action={activarPlantilla}>
            <input type="hidden" name="id" value="predeterminada" />
            <button className="enlace text-sm">Volver a la plantilla de mi especialidad</button>
          </form>
        )}
      </section>

      <section aria-labelledby="predeterminadas" className="space-y-4">
        <div>
          <h2 id="predeterminadas" className="subtitulo">Plantillas listas</h2>
          <p className="text-sm text-slate-600">Al usar una, se copia a tus plantillas para que la ajustes a tu consulta.</p>
        </div>
        {propias.length > 0 && (
          <ul className="grid gap-4 lg:grid-cols-2">
            {propias.map((p) => <TarjetaPredeterminada key={p.clave} p={p} enUso={!enUso.id && p.clave === plantillaPorDefecto(slug).clave} />)}
          </ul>
        )}
        <details className="group rounded-xl border border-slate-200 bg-white">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden">
            <span className="font-bold text-tinta">Otras especialidades</span>
            <span className="text-sm font-semibold text-marca-700 group-open:hidden">Ver {otras.length}</span>
            <span className="hidden text-sm font-semibold text-slate-600 group-open:inline">Cerrar</span>
          </summary>
          <div className="space-y-6 border-t border-slate-200 bg-slate-50 p-5">
            {[...porEspecialidad].map(([esp, lista]) => (
              <div key={esp}>
                <h3 className="mb-2 text-sm font-bold text-slate-700">{nombreEspecialidad(esp)}</h3>
                <ul className="grid gap-4 lg:grid-cols-2">
                  {lista.map((p) => <TarjetaPredeterminada key={p.clave} p={p} enUso={!enUso.id && p.clave === plantillaPorDefecto(slug).clave} />)}
                </ul>
              </div>
            ))}
          </div>
        </details>
      </section>
    </div>
  );
}
