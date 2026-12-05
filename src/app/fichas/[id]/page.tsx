import Link from "next/link";
import { notFound } from "next/navigation";
import { Ficha, FlechaAtras } from "@/components/marca";
import { datosDelModulo, moduloDe, type Datos } from "@/lib/especialidades";
import { formatoFechaCorta } from "@/lib/fechas";
import { camposRetirados, COMUNES_FICHA, plantillaDesdeFila, plantillaPorDefecto } from "@/lib/plantillas";
import { requerirSesion } from "@/lib/sesion";
import { valorLegible, valorSuelto } from "@/lib/valores-ficha";

export const metadata = { title: "Ficha clínica" };

type Abierta = {
  como: "titular" | "tercero";
  ficha: Record<string, unknown> & { datos_especialidad: unknown; actualizado_en: string; alergias: string | null };
  paciente: { nombre: string };
  profesional: { nombre: string; titulo: string | null; registro_sis: string | null; especialidad: string | null; slug: string | null };
  plantilla: Record<string, unknown> | null;
  atenciones: { id: string; fecha: string; motivo: string | null; diagnostico: string | null; indicaciones: string | null; notas: string | null; datos_especialidad: unknown }[];
};

const texto = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

function Mediciones({ d, campos, retirados }: { d: Datos; campos: ReturnType<typeof plantillaPorDefecto>["atencion"]; retirados: ReturnType<typeof camposRetirados> }) {
  const actuales = campos.filter((c) => d[c.clave] != null && d[c.clave] !== "");
  if (!actuales.length && !retirados.length) return null;
  return (
    <dl className="flex flex-wrap gap-x-5 gap-y-1">
      {actuales.map((c) => (
        <div key={c.clave} className="flex gap-1.5"><dt className="text-sm font-semibold text-slate-600">{c.etiqueta}</dt><dd className="cifra">{valorLegible(c, d[c.clave])}</dd></div>
      ))}
      {retirados.map((r) => (
        <div key={r.clave} className="flex gap-1.5"><dt className="text-sm font-semibold text-slate-600">{r.etiqueta}</dt><dd className="cifra">{valorSuelto(r.valor)}</dd></div>
      ))}
    </dl>
  );
}

/** Ley 20.584: la paciente titular, o quien ella autorizó, lee la ficha. La apertura queda registrada. */
export default async function VerFicha({ params }: PageProps<"/fichas/[id]">) {
  const { id: fichaId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(fichaId)) notFound();
  const { supabase } = await requerirSesion();
  const { data, error } = await supabase.rpc("abrir_ficha", { p_ficha: fichaId });
  if (error || !data) notFound();
  const v = data as Abierta;
  const slug = moduloDe(v.profesional.slug).slug;
  const plantilla = v.plantilla ? plantillaDesdeFila(v.plantilla) : plantillaPorDefecto(v.profesional.slug);
  const datos = datosDelModulo(v.ficha.datos_especialidad, slug);
  const camposFicha = plantilla.ficha.filter((c) => datos[c.clave] != null && datos[c.clave] !== "");
  const retiradosFicha = camposRetirados(datos, plantilla);
  const comunes = COMUNES_FICHA.map((c) => ({ ...c, valor: texto(v.ficha[c.clave]) })).filter((c) => c.valor);
  const alergias = texto(v.ficha.alergias);
  const esTercero = v.como === "tercero";

  return (
    <div className="contenedor space-y-8 py-8 sm:py-10">
      <div>
        <Link href="/fichas" className="enlace inline-flex items-center gap-1 text-[15px]"><FlechaAtras className="size-4" />Mi ficha clínica</Link>
        <h1 className="titulo mt-4">{esTercero ? `Ficha de ${v.paciente.nombre}` : "Tu ficha"} con {v.profesional.nombre}</h1>
        <p className="mt-1 text-[15px] text-slate-600">
          {[v.profesional.especialidad, v.profesional.titulo, v.profesional.registro_sis ? `Registro SIS ${v.profesional.registro_sis}` : null].filter(Boolean).join(" · ")}
        </p>
      </div>

      <p className="flex items-start gap-3 rounded-xl border border-marca-200 bg-marca-50 px-4 py-3 text-[15px]">
        <Ficha className="mt-0.5 size-5 shrink-0 text-marca-700" />
        <span>
          {esTercero
            ? `${v.paciente.nombre} te autorizó a ver esta ficha. Es información reservada: úsala solo para el fin con que te la compartió. Esta apertura quedó registrada y ella la ve.`
            : "Solo lectura. Si algo no está bien, pídele a tu profesional que lo corrija: cada corrección guarda la versión anterior. Esta apertura quedó en tu registro de accesos."}
        </span>
      </p>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <section aria-labelledby="historial">
          <h2 id="historial" className="subtitulo">Historial de atenciones</h2>
          {v.atenciones.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-slate-300 bg-white px-5 py-6 text-[15px] text-slate-600">Aún no hay atenciones registradas.</p>
          ) : (
            <ol className="mt-3 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
              {v.atenciones.map((a) => {
                const d = datosDelModulo(a.datos_especialidad, slug);
                return (
                  <li key={a.id} className="grid gap-x-6 gap-y-2 p-5 sm:grid-cols-[9rem_minmax(0,1fr)]">
                    <div>
                      <p className="mayus font-semibold">{formatoFechaCorta(a.fecha)}</p>
                      {a.motivo && <p className="text-sm text-slate-600">{a.motivo}</p>}
                    </div>
                    <div className="space-y-2 text-[15px]">
                      <Mediciones d={d} campos={plantilla.atencion} retirados={camposRetirados(d, plantilla)} />
                      <dl className="space-y-2">
                        {a.diagnostico && <div><dt className="text-sm font-semibold text-slate-600">Diagnóstico</dt><dd>{a.diagnostico}</dd></div>}
                        {a.indicaciones && <div><dt className="text-sm font-semibold text-slate-600">Indicaciones</dt><dd className="whitespace-pre-line">{a.indicaciones}</dd></div>}
                        {a.notas && <div><dt className="text-sm font-semibold text-slate-600">Evolución</dt><dd className="whitespace-pre-line text-slate-700">{a.notas}</dd></div>}
                      </dl>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <section aria-labelledby="datos" className="h-fit rounded-xl border border-slate-200 bg-white">
          <div className="flex items-baseline justify-between gap-3 border-b border-slate-200 px-5 py-4">
            <h2 id="datos" className="subtitulo">Ficha clínica</h2>
            <span className="text-sm text-slate-600">Al día el {formatoFechaCorta(v.ficha.actualizado_en)}</span>
          </div>
          <div className="space-y-4 p-5 text-[15px]">
            <dl className={`rounded-lg px-3 py-2 ${alergias ? "bg-alerta-claro" : "bg-slate-50"}`}>
              <dt className={`text-sm font-semibold ${alergias ? "text-alerta" : "text-slate-600"}`}>Alergias</dt>
              <dd className={alergias ? "font-bold text-[#5c2d07]" : "text-slate-600"}>{alergias ?? "No registradas"}</dd>
            </dl>
            {camposFicha.length > 0 && (
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                {camposFicha.map((c) => (
                  <div key={c.clave} className="min-w-0">
                    <dt className="text-sm font-semibold text-slate-600">{c.etiqueta}</dt>
                    <dd className="break-words">{valorLegible(c, datos[c.clave])}</dd>
                  </div>
                ))}
                {retiradosFicha.map((r) => (
                  <div key={r.clave} className="min-w-0">
                    <dt className="text-sm font-semibold text-slate-600">{r.etiqueta}</dt>
                    <dd className="break-words">{valorSuelto(r.valor)}</dd>
                  </div>
                ))}
              </dl>
            )}
            <dl className="space-y-4">
            {comunes.map((c) => (
              <div key={c.clave}>
                <dt className="text-sm font-semibold text-slate-600">{c.etiqueta}</dt>
                <dd className="whitespace-pre-line">{c.valor}</dd>
              </div>
            ))}
            </dl>
          </div>
        </section>
      </div>
    </div>
  );
}
