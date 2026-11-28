import Link from "next/link";
import { Aviso } from "@/components/aviso";
import { FlechaAtras, Lupa } from "@/components/marca";
import { SelectorBloques } from "@/components/selector-bloques";
import { moduloDe } from "@/lib/especialidades";
import { esFechaValida, formatoPrecio, hoyChile } from "@/lib/fechas";
import { iniciales } from "@/lib/iniciales";
import { requerirProfesional } from "@/lib/sesion";
import { agendarDesdePanel } from "./acciones";

export const metadata = { title: "Nueva cita" };

type Paciente = { id: string; nombre: string; rut: string | null; telefono: string | null };

const UUID = /^[0-9a-f-]{36}$/i;

function Paso({ n, titulo, hecho, children }: { n: number; titulo: string; hecho?: boolean; children: React.ReactNode }) {
  return (
    <section aria-labelledby={`paso-${n}`} className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
      <h2 id={`paso-${n}`} className="flex items-center gap-3 text-lg font-bold">
        <span
          aria-hidden="true"
          className={`cifra flex size-8 shrink-0 items-center justify-center rounded-full text-[15px] ${hecho ? "bg-marca-700 text-white" : "bg-marca-50 text-marca-800"}`}
        >
          {n}
        </span>
        {titulo}
      </h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** CU-12: la profesional agenda una hora para su paciente, nueva o que ya atiende. */
export default async function NuevaCita({ searchParams }: PageProps<"/panel/citas/nueva">) {
  const sp = await searchParams;
  const { id, supabase } = await requerirProfesional();
  const q = typeof sp.q === "string" ? sp.q.trim().toLowerCase().slice(0, 80) : "";
  const pacienteParam = typeof sp.paciente === "string" ? sp.paciente : "";
  const esNueva = pacienteParam === "nueva";
  const fecha = esFechaValida(sp.fecha as string) ? (sp.fecha as string) : hoyChile();

  // RLS: perfiles solo devuelve a la propia profesional y a sus pacientes.
  const [{ data: perfiles }, { data: servicios }, { data: horarios }, { data: pro }] = await Promise.all([
    supabase.from("perfiles").select("id, nombre, rut, telefono").neq("id", id).order("nombre").limit(2000),
    supabase.from("servicios").select("id, nombre, duracion_min, precio").eq("profesional_id", id).eq("activo", true).order("nombre"),
    supabase.from("horarios").select("dia_semana").eq("profesional_id", id),
    supabase.from("profesionales").select("especialidad:especialidades(slug)").eq("id", id).single(),
  ]);
  const pacientes = (perfiles ?? []) as Paciente[];
  const elegida = UUID.test(pacienteParam) ? pacientes.find((p) => p.id === pacienteParam) : undefined;
  const lista = servicios ?? [];
  const servicio = lista.find((s) => s.id === sp.servicio) ?? (lista.length === 1 ? lista[0] : undefined);
  const slug = (pro?.especialidad as unknown as { slug: string } | null)?.slug;

  const conPaciente = esNueva || !!elegida;
  const url = (cambios: Record<string, string | undefined>) => {
    const base: Record<string, string | undefined> = {
      paciente: esNueva ? "nueva" : elegida?.id,
      servicio: servicio?.id,
      fecha: sp.fecha ? fecha : undefined,
      ...cambios,
    };
    const p = new URLSearchParams(Object.entries(base).filter((e): e is [string, string] => !!e[1]));
    return `/panel/citas/nueva${p.size ? `?${p}` : ""}`;
  };

  const encontradas = (q
    ? pacientes.filter((p) => p.nombre.toLowerCase().includes(q) || (p.rut ?? "").toLowerCase().replace(/\./g, "").includes(q.replace(/\./g, "")))
    : pacientes
  ).slice(0, 30);

  const camposNueva = (
    <fieldset className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5">
      <legend className="px-1 text-lg font-bold">Datos de tu paciente</legend>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="etiqueta" htmlFor="nombre">Nombre completo</label>
          <input className="campo" id="nombre" name="nombre" required minLength={3} maxLength={120} autoComplete="off" />
        </div>
        <div>
          <label className="etiqueta" htmlFor="email">Correo <span className="font-normal text-slate-500">(opcional)</span></label>
          <input className="campo" id="email" name="email" type="email" maxLength={254} autoComplete="off" />
        </div>
        <div>
          <label className="etiqueta" htmlFor="telefono">Teléfono <span className="font-normal text-slate-500">(opcional)</span></label>
          <input className="campo" id="telefono" name="telefono" type="tel" inputMode="tel" maxLength={20} placeholder="+56 9 1234 5678" autoComplete="off" />
        </div>
        <div>
          <label className="etiqueta" htmlFor="rut">RUT <span className="font-normal text-slate-500">(opcional)</span></label>
          <input className="campo" id="rut" name="rut" maxLength={12} placeholder="12.345.678-5" autoComplete="off" />
        </div>
      </div>
      <p className="text-sm text-slate-600">
        Con correo le llega la confirmación y el recordatorio, y puede crear su cuenta con ese correo para ver sus citas.
      </p>
    </fieldset>
  );

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <Link href="/panel" className="enlace inline-flex items-center gap-1 text-[15px]"><FlechaAtras className="size-4" />Agenda</Link>
        <h1 className="titulo mt-3">Nueva cita</h1>
        <p className="mt-1 text-[15px] text-slate-600">Agenda una hora para tu paciente en un bloque libre de tu horario.</p>
      </div>

      <Aviso error={sp.error} ok={sp.ok} />

      <Paso n={1} titulo="Paciente" hecho={conPaciente}>
        {conPaciente ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-marca-50 px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="insignia size-9">{esNueva ? "+" : iniciales(elegida!.nombre)}</span>
              <div className="min-w-0">
                <p className="truncate font-semibold">{esNueva ? "Paciente nueva" : elegida!.nombre}</p>
                <p className="text-sm text-slate-600">{esNueva ? "Completa sus datos al elegir la hora." : elegida!.rut ?? elegida!.telefono ?? "Sin RUT"}</p>
              </div>
            </div>
            <Link className="enlace text-[15px]" href={url({ paciente: undefined })}>Cambiar</Link>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <form role="search" className="relative min-w-0 flex-1 basis-64" action="/panel/citas/nueva">
                {servicio && <input type="hidden" name="servicio" value={servicio.id} />}
                <label htmlFor="q" className="sr-only">Buscar paciente por nombre o RUT</label>
                <Lupa className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-slate-500" />
                <input id="q" className="campo pl-10" name="q" type="search" defaultValue={q} placeholder="Buscar por nombre o RUT" />
              </form>
              <Link className="btn-sec" href={url({ paciente: "nueva" })}>Paciente nueva</Link>
            </div>
            {encontradas.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-300 px-4 py-5 text-[15px] text-slate-700">
                {q ? `Nadie coincide con “${q}”. Prueba con el apellido o regístrala como paciente nueva.` : "Aún no tienes pacientes. Registra a tu primera paciente nueva."}
              </p>
            ) : (
              <ul className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200" aria-label="Tus pacientes">
                {encontradas.map((p) => (
                  <li key={p.id}>
                    <Link href={url({ paciente: p.id })} className="flex min-h-14 items-center gap-3 px-4 py-2.5 hover:bg-marca-50/60">
                      <span className="insignia size-9">{iniciales(p.nombre)}</span>
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{p.nombre}</span>
                        <span className="block text-sm text-slate-600">{[p.rut, p.telefono].filter(Boolean).join(" · ") || "Sin RUT"}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Paso>

      <Paso n={2} titulo="Prestación" hecho={!!servicio}>
        {lista.length === 0 ? (
          <p className="text-[15px] text-slate-700">
            Primero crea una prestación en <Link className="enlace" href="/panel/servicios">Prestaciones</Link>.
          </p>
        ) : (
          <ul className="flex flex-wrap gap-2" aria-label="Tus prestaciones">
            {lista.map((s) => (
              <li key={s.id}>
                <Link
                  href={url({ servicio: s.id })}
                  scroll={false}
                  aria-current={s.id === servicio?.id ? "true" : undefined}
                  className={`chip gap-2 ${s.id === servicio?.id ? "chip-activo" : ""}`}
                >
                  {s.nombre}
                  <span className={`cifra text-sm ${s.id === servicio?.id ? "text-marca-100" : "text-slate-600"}`}>{s.duracion_min} min{s.precio != null ? ` · ${formatoPrecio(s.precio)}` : ""}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Paso>

      <Paso n={3} titulo="Día y hora">
        {!conPaciente || !servicio ? (
          <p className="text-[15px] text-slate-600">Elige {!conPaciente ? "a tu paciente" : ""}{!conPaciente && !servicio ? " y " : ""}{!servicio ? "la prestación" : ""} para ver tus horas libres.</p>
        ) : (horarios ?? []).length === 0 ? (
          <p className="text-[15px] text-slate-700">
            Aún no tienes horario de atención. Agrégalo en <Link className="enlace" href="/panel/horarios">Horarios</Link>.
          </p>
        ) : (
          <SelectorBloques
            supabase={supabase}
            servicioId={servicio.id}
            fecha={fecha}
            diasConHorario={(horarios ?? []).map((h) => h.dia_semana)}
            rutaBase={url({ fecha: undefined })}
            accion={agendarDesdePanel}
            ocultos={{ paciente: esNueva ? "nueva" : elegida!.id, servicio: servicio.id, fecha }}
            textoBoton="Agendar cita"
            conMotivo
            etiquetaMotivo="Motivo de consulta (opcional)"
            ejemploMotivo={moduloDe(slug).ejemplos.motivo}
            extra={esNueva ? camposNueva : undefined}
          />
        )}
      </Paso>
    </div>
  );
}
