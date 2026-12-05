import Link from "next/link";
import { Aviso } from "@/components/aviso";
import { Formulario } from "@/components/formulario";
import { Escudo, Ficha } from "@/components/marca";
import { estadoAutorizacion, type Acceso, type Autorizacion, type EstadoAutorizacion } from "@/lib/accesos";
import { formatoFechaCorta, instanteActual } from "@/lib/fechas";
import { requerirSesion } from "@/lib/sesion";
import { autorizarTercero, revocarAutorizacion } from "./acciones";
import { RegistroAccesos } from "./registro-accesos";

export const metadata = { title: "Mi ficha clínica" };

type Visible = {
  ficha_id: string;
  como: "titular" | "tercero";
  paciente_nombre: string;
  profesional_id: string;
  profesional_nombre: string;
  especialidad: string | null;
  actualizado_en: string;
};

const ESTADOS: Record<EstadoAutorizacion, { t: string; c: string }> = {
  activa: { t: "Puede ver", c: "bg-menta text-acento-oscuro" },
  pendiente: { t: "Invitación enviada", c: "bg-slate-100 text-slate-700" },
  vencida: { t: "Invitación vencida", c: "bg-alerta-claro text-alerta" },
  revocada: { t: "Sin permiso", c: "bg-slate-100 text-slate-600" },
};

function FilaFicha({ f }: { f: Visible }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
      <div className="min-w-0">
        <p className="font-semibold">
          {f.como === "tercero" && <>{f.paciente_nombre}, con </>}
          {f.profesional_nombre}
        </p>
        <p className="text-sm text-slate-600">
          {f.especialidad ?? "Profesional de la salud"} · al día el {formatoFechaCorta(f.actualizado_en)}
        </p>
      </div>
      <Link className="btn-sec" href={`/fichas/${f.ficha_id}`}>Ver ficha</Link>
    </li>
  );
}

export default async function MiFicha({ searchParams }: PageProps<"/fichas">) {
  const sp = await searchParams;
  const { id, supabase } = await requerirSesion();
  const [{ data: vis }, { data: aut }, { data: acc }] = await Promise.all([
    supabase.rpc("fichas_visibles"),
    supabase
      .from("autorizaciones_ficha")
      .select("id, nombre, email, relacion, profesional_id, invitacion_vence, aceptada_en, revocada_en")
      .eq("paciente_id", id)
      .is("revocada_en", null)
      .order("creada_en", { ascending: false }),
    supabase.rpc("accesos_ficha", { p_limite: 60 }),
  ]);
  const visibles = (vis ?? []) as Visible[];
  const propias = visibles.filter((f) => f.como === "titular");
  const compartidas = visibles.filter((f) => f.como === "tercero");
  const autorizaciones = (aut ?? []) as Autorizacion[];
  const accesos = (acc ?? []) as Acceso[];
  const ahora = instanteActual();
  const profesionales = [...new Map(propias.map((f) => [f.profesional_id, f])).values()];
  const nombrePro = (pid: string | null) => (pid ? profesionales.find((p) => p.profesional_id === pid)?.profesional_nombre ?? "una profesional" : null);

  return (
    <div className="contenedor space-y-10 py-8 sm:py-10">
      <div className="max-w-[46rem]">
        <h1 className="titulo">Mi ficha clínica</h1>
        <p className="mt-2 text-[15px] text-slate-600">
          Tu ficha es reservada por ley (Ley 20.584). Solo la ven quienes te atienden, tú y las personas que tú autorices. Cada vez que alguien la abre queda registrado abajo.
        </p>
      </div>
      <Aviso error={sp.error} ok={sp.ok} />

      <section aria-labelledby="tus-fichas">
        <h2 id="tus-fichas" className="subtitulo flex items-center gap-2"><Ficha className="size-5 text-marca-700" />Tus fichas</h2>
        {propias.length ? (
          <ul className="mt-3 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
            {propias.map((f) => <FilaFicha key={f.ficha_id} f={f} />)}
          </ul>
        ) : (
          <p className="mt-3 rounded-xl border border-dashed border-slate-300 bg-white px-5 py-6 text-[15px] text-slate-600">
            Aún no tienes fichas. Se crean cuando una profesional te atiende y registra tu consulta.
          </p>
        )}
      </section>

      {compartidas.length > 0 && (
        <section aria-labelledby="compartidas-t" id="compartidas">
          <h2 id="compartidas-t" className="subtitulo">Compartidas contigo</h2>
          <p className="mt-1 text-[15px] text-slate-600">Te autorizaron a verlas. Úsalas solo para el fin con que te las compartieron.</p>
          <ul className="mt-3 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
            {compartidas.map((f) => <FilaFicha key={f.ficha_id} f={f} />)}
          </ul>
        </section>
      )}

      <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section aria-labelledby="permisos-t" id="permisos" className="space-y-4">
          <div>
            <h2 id="permisos-t" className="subtitulo flex items-center gap-2"><Escudo className="size-5 text-marca-700" />Quién puede ver tu ficha</h2>
            <p className="mt-1 text-[15px] text-slate-600">Puedes autorizar a un familiar o a quien te acompañe. Le llega una invitación por correo y puedes quitarle el permiso cuando quieras.</p>
          </div>
          <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
            <li className="flex items-center justify-between gap-3 px-5 py-3">
              <p className="font-semibold">Tú</p>
              <span className="text-sm text-slate-600">Siempre</span>
            </li>
            {profesionales.map((p) => (
              <li key={p.profesional_id} className="flex items-center justify-between gap-3 px-5 py-3">
                <div className="min-w-0">
                  <p className="font-semibold">{p.profesional_nombre}</p>
                  <p className="text-sm text-slate-600">Te atiende. Ve solo la ficha que ella lleva.</p>
                </div>
                <span className="text-sm text-slate-600">Tratante</span>
              </li>
            ))}
            {autorizaciones.map((a) => {
              const e = ESTADOS[estadoAutorizacion(a, ahora)];
              return (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="font-semibold">{a.nombre}{a.relacion && <span className="font-normal text-slate-600">, {a.relacion}</span>}</p>
                    <p className="text-sm break-words text-slate-600">
                      {a.email} · {a.profesional_id ? `solo la ficha con ${nombrePro(a.profesional_id)}` : "todas tus fichas"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`rounded-full px-3 py-1 text-sm font-semibold ${e.c}`}>{e.t}</span>
                    <form action={revocarAutorizacion}>
                      <input type="hidden" name="autorizacion" value={a.id} />
                      <button className="btn-peligro" aria-label={`Quitar permiso a ${a.nombre}`}>Quitar</button>
                    </form>
                  </div>
                </li>
              );
            })}
          </ul>

          <Formulario action={autorizarTercero} limpiarAlGuardar className="rounded-xl border border-slate-200 bg-white">
            <h3 className="border-b border-slate-200 px-5 py-4 font-bold text-marca-800">Autorizar a alguien</h3>
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <div>
                <label className="etiqueta" htmlFor="nombre">Nombre</label>
                <input className="campo" id="nombre" name="nombre" required minLength={2} maxLength={120} autoComplete="off" />
              </div>
              <div>
                <label className="etiqueta" htmlFor="relacion">Relación <span className="font-normal text-slate-500">(opcional)</span></label>
                <input className="campo" id="relacion" name="relacion" maxLength={60} placeholder="Hija, pareja, cuidadora" />
              </div>
              <div className="sm:col-span-2">
                <label className="etiqueta" htmlFor="email">Correo</label>
                <input className="campo" id="email" name="email" type="email" required maxLength={254} autoComplete="off" />
                <p className="mt-1 text-sm text-slate-600">Solo podrá aceptar entrando con este correo.</p>
              </div>
              <div className="sm:col-span-2">
                <label className="etiqueta" htmlFor="alcance">Qué puede ver</label>
                <select className="campo" id="alcance" name="alcance" defaultValue="todas">
                  <option value="todas">Todas mis fichas</option>
                  {profesionales.map((p) => (
                    <option key={p.profesional_id} value={p.profesional_id}>Solo mi ficha con {p.profesional_nombre}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="rounded-b-xl border-t border-slate-200 bg-slate-50 px-5 py-4">
              <button className="btn">Enviar invitación</button>
            </div>
          </Formulario>
        </section>

        <section aria-labelledby="registro-t" className="space-y-4">
          <div>
            <h2 id="registro-t" className="subtitulo">Registro de accesos</h2>
            <p className="mt-1 text-[15px] text-slate-600">Quién abrió o escribió en tu ficha, y cuándo. Lo de personas autorizadas se marca en color.</p>
          </div>
          <RegistroAccesos accesos={accesos} yo={id} vacio="Todavía nadie ha abierto tu ficha." />
        </section>
      </div>
    </div>
  );
}
