import Link from "next/link";
import { iniciales } from "@/lib/iniciales";
import { notFound } from "next/navigation";
import { cargarProfesional } from "@/lib/consultas";
import { DIAS, formatoPrecio } from "@/lib/fechas";
import { Ubicacion } from "@/components/marca";
import { diasDeLugar, direccionLugar, lugaresConHorario, textoDias } from "@/lib/lugares";

export default async function PerfilProfesional({ params }: PageProps<"/profesionales/[id]">) {
  const { id } = await params;
  const pro = await cargarProfesional(id);
  if (!pro) notFound();
  const servicios = pro.servicios.filter((s) => s.activo);
  // Lunes primero; las franjas de un mismo día se juntan en una línea.
  // CU-16: lugares donde atiende (con horario). Con varios, cada franja dice dónde es.
  const lugares = lugaresConHorario(pro.lugares, pro.horarios);
  const varios = lugares.length > 1;
  const nombreLugar = new Map(lugares.map((l) => [l.id, l.nombre]));
  const comunas = [...new Set((lugares.length ? lugares : pro.lugares).map((l) => l.comuna?.trim()).filter(Boolean))];
  const porDia = new Map<number, { t: string; lugar?: string }[]>();
  for (const h of [...pro.horarios].sort((a, b) => a.hora_inicio.localeCompare(b.hora_inicio))) {
    porDia.set(h.dia_semana, [
      ...(porDia.get(h.dia_semana) ?? []),
      { t: `${h.hora_inicio.slice(0, 5)} a ${h.hora_fin.slice(0, 5)}`, lugar: varios ? nombreLugar.get(h.lugar_id ?? "") : undefined },
    ]);
  }
  const unLugar = lugares[0] ?? pro.lugares[0];
  const dias = [1, 2, 3, 4, 5, 6, 0];

  return (
    <>
      <div className="border-b border-slate-200 bg-white">
        <div className="contenedor flex flex-wrap items-center gap-5 py-8 sm:py-10">
          <span className="insignia size-16 text-xl sm:size-20 sm:text-2xl">{iniciales(pro.nombre)}</span>
          <div className="min-w-0">
            <h1 className="titulo sm:text-[40px] sm:leading-[1.05]">{pro.nombre}</h1>
            <p className="mt-1 text-lg text-slate-700">{pro.especialidad?.profesion}{pro.titulo ? `, ${pro.titulo}` : ""}</p>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[15px] text-slate-600">
              {(comunas.length > 0 || pro.comuna) && (
                <span className="flex items-center gap-1 font-medium"><Ubicacion className="size-4" />{comunas.length ? comunas.join(" · ") : pro.comuna}</span>
              )}
              {pro.registro_sis && <span>Registro en la Superintendencia de Salud <span className="cifra text-tinta">{pro.registro_sis}</span></span>}
            </div>
          </div>
        </div>
      </div>

      <div className="contenedor grid gap-8 py-8 sm:py-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-10">
          <section>
            <h2 className="subtitulo text-xl">Elige qué necesitas</h2>
            {servicios.length === 0 ? (
              <p className="mt-3 rounded-xl border border-dashed border-slate-300 bg-white px-5 py-6 text-slate-600">Todavía no publica prestaciones. Vuelve en unos días.</p>
            ) : (
              <ul className="mt-4 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
                {servicios.map((s) => (
                  <li key={s.id} className="group relative flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4 transition-colors hover:bg-marca-50/50 sm:px-6">
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[17px] font-semibold">
                        <Link href={`/profesionales/${pro.id}/reservar?servicio=${s.id}`} className="after:absolute after:inset-0">{s.nombre}</Link>
                      </h3>
                      {s.descripcion && <p className="mt-0.5 text-[15px] text-slate-600">{s.descripcion}</p>}
                    </div>
                    <div className="flex items-center gap-6">
                      <span className="cifra text-[15px] text-slate-600">{s.duracion_min} min</span>
                      <span className="cifra w-24 text-right text-lg">{s.precio != null ? formatoPrecio(s.precio) : ""}</span>
                      <span className="btn pointer-events-none">Ver horas</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {pro.bio && (
            <section>
              <h2 className="subtitulo text-xl">Sobre {pro.nombre.split(" ")[0]}</h2>
              <p className="mt-3 max-w-[65ch] text-[17px] leading-relaxed whitespace-pre-line text-slate-700">{pro.bio}</p>
            </section>
          )}
        </div>

        <aside className="space-y-6 lg:pt-1">
          {varios ? (
            <div>
              <h2 className="font-bold">Dónde atiende</h2>
              <ul className="mt-2 space-y-3">
                {lugares.map((l) => (
                  <li key={l.id} className="flex gap-2.5 text-[15px]">
                    <Ubicacion className="mt-0.5 size-4 shrink-0 text-marca-700" />
                    <span className="min-w-0">
                      <span className="block font-semibold">{l.nombre}</span>
                      {direccionLugar(l) && <span className="block text-slate-700">{direccionLugar(l)}</span>}
                      <span className="mayus block text-sm font-medium text-marca-800">{textoDias(diasDeLugar(pro.horarios, l.id))}</span>
                      {l.indicaciones && <span className="block text-sm text-slate-600">{l.indicaciones}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (unLugar && direccionLugar(unLugar)) || pro.direccion || pro.comuna ? (
            <div>
              <h2 className="font-bold">Consulta</h2>
              <p className="mt-1 text-[15px] text-slate-700">{unLugar && direccionLugar(unLugar) ? direccionLugar(unLugar) : direccionLugar(pro)}</p>
              {unLugar?.indicaciones && <p className="text-sm text-slate-600">{unLugar.indicaciones}</p>}
            </div>
          ) : null}
          <div>
            <h2 className="font-bold">Horario de atención</h2>
            {porDia.size === 0 ? (
              <p className="mt-1 text-[15px] text-slate-700">Sin horario publicado.</p>
            ) : (
              <dl className="mt-2 divide-y divide-slate-200 border-y border-slate-200 text-[15px]">
                {dias.map((d) => (
                  <div key={d} className="flex justify-between gap-4 py-2">
                    <dt className={porDia.has(d) ? "font-medium" : "text-slate-500"}>{DIAS[d]}</dt>
                    <dd className={`text-right ${porDia.has(d) ? "" : "text-slate-500"}`}>
                      {porDia.has(d)
                        ? porDia.get(d)!.map((f) => (
                            <span key={f.t} className="block">
                              {f.t}
                              {f.lugar && <span className="block text-sm text-slate-600">{f.lugar}</span>}
                            </span>
                          ))
                        : "No atiende"}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
