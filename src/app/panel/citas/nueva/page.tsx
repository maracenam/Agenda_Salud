import Link from "next/link";
import { Aviso } from "@/components/aviso";
import { FlechaAtras, Lupa } from "@/components/marca";
import { CamposPacienteNueva } from "@/components/campos-paciente-nueva";
import { PrestacionPersonalizada } from "@/components/prestacion-personalizada";
import { SelectorBloques } from "@/components/selector-bloques";
import { moduloDe } from "@/lib/especialidades";
import { diaSemana, esFechaValida, formatoPrecio, hoyChile, inicioDiaChile, instanteActual, minutosChile, sumarDias } from "@/lib/fechas";
import { DURACIONES, type Rango } from "@/lib/hora-libre";
import { iniciales } from "@/lib/iniciales";
import { requerirProfesional } from "@/lib/sesion";
import { agendarDesdePanel } from "./acciones";
import { ElegirLugar } from "@/components/elegir-lugar";
import { diasDeLugar, elegirLugar, type Lugar } from "@/lib/lugares";

export const metadata = { title: "Nueva cita" };

type Paciente = { id: string; nombre: string; rut: string | null; telefono: string | null };

const UUID = /^[0-9a-f-]{36}$/i;
const FORM = "form-cita";

/** Minutos del día [00:00, 24:00] que ocupa un rango de instantes, recortado a ese día. */
function rangoDelDia(inicio: string, fin: string, desde: Date, hasta: Date): Rango {
  return {
    ini: new Date(inicio) <= desde ? 0 : minutosChile(inicio),
    fin: new Date(fin) >= hasta ? 24 * 60 : minutosChile(fin),
  };
}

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
  const [{ data: perfiles }, { data: servicios }, { data: horarios }, { data: pro }, { data: lugaresBD }] = await Promise.all([
    supabase.from("perfiles").select("id, nombre, rut, telefono").neq("id", id).order("nombre").limit(2000),
    supabase.from("servicios").select("id, nombre, duracion_min, precio").eq("profesional_id", id).eq("activo", true).order("nombre"),
    supabase.from("horarios").select("dia_semana, hora_inicio, hora_fin, lugar_id").eq("profesional_id", id),
    supabase.from("profesionales").select("especialidad:especialidades(slug)").eq("id", id).single(),
    supabase.from("lugares").select("id, nombre, direccion, comuna, color").eq("profesional_id", id).eq("activo", true).order("creado_en").order("id"),
  ]);
  // CU-16: con varios lugares se elige dónde será la cita; las horas y días son los de ese lugar.
  const lugares = (lugaresBD ?? []) as Lugar[];
  const varios = lugares.length > 1;
  const lugar = varios ? elegirLugar(lugares, sp.lugar) : undefined;
  const horariosLugar = (horarios ?? []).filter((h) => !lugar || h.lugar_id === lugar.id);
  const pacientes = (perfiles ?? []) as Paciente[];
  const elegida = UUID.test(pacienteParam) ? pacientes.find((p) => p.id === pacienteParam) : undefined;
  const lista = servicios ?? [];
  // "otra": prestación escrita en el momento, con su duración en la URL para calcular las horas.
  const otra = sp.servicio === "otra";
  const duracionOtra = DURACIONES.includes(Number(sp.duracion)) ? Number(sp.duracion) : 30;
  const servicio = otra ? undefined : (lista.find((s) => s.id === sp.servicio) ?? (lista.length === 1 ? lista[0] : undefined));
  const conPrestacion = otra || !!servicio;
  const slug = (pro?.especialidad as unknown as { slug: string } | null)?.slug;
  const modulo = moduloDe(slug);

  const conPaciente = esNueva || !!elegida;
  const url = (cambios: Record<string, string | undefined>) => {
    const base: Record<string, string | undefined> = {
      paciente: esNueva ? "nueva" : elegida?.id,
      servicio: otra ? "otra" : servicio?.id,
      duracion: otra ? String(duracionOtra) : undefined,
      fecha: sp.fecha ? fecha : undefined,
      lugar: lugar?.id,
      ...cambios,
    };
    const p = new URLSearchParams(Object.entries(base).filter((e): e is [string, string] => !!e[1]));
    return `/panel/citas/nueva${p.size ? `?${p}` : ""}`;
  };

  // Lo que ya hay ese día, para avisar en "Otra hora" si choca o queda fuera del horario.
  let horaLibre: React.ComponentProps<typeof SelectorBloques>["horaLibre"];
  if (conPaciente && conPrestacion) {
    const desde = inicioDiaChile(fecha);
    const hasta = inicioDiaChile(sumarDias(fecha, 1));
    const [{ data: citasDia }, { data: bloqueosDia }] = await Promise.all([
      supabase.from("citas").select("inicio, fin").eq("profesional_id", id).neq("estado", "cancelada")
        .lt("inicio", hasta.toISOString()).gt("fin", desde.toISOString()).order("inicio"),
      supabase.from("bloqueos").select("inicio, fin").eq("profesional_id", id)
        .lt("inicio", hasta.toISOString()).gt("fin", desde.toISOString()),
    ]);
    horaLibre = {
      duracion: otra ? duracionOtra : servicio!.duracion_min,
      horarios: horariosLugar
        .filter((h) => h.dia_semana === diaSemana(fecha))
        .map((h) => ({ ini: Number(h.hora_inicio.slice(0, 2)) * 60 + Number(h.hora_inicio.slice(3, 5)), fin: Number(h.hora_fin.slice(0, 2)) * 60 + Number(h.hora_fin.slice(3, 5)) }))
        .sort((a, b) => a.ini - b.ini),
      citas: (citasDia ?? []).map((c) => rangoDelDia(c.inicio, c.fin, desde, hasta)),
      bloqueos: (bloqueosDia ?? []).map((b) => rangoDelDia(b.inicio, b.fin, desde, hasta)),
      ahora: fecha === hoyChile() ? minutosChile(new Date(instanteActual())) : null,
    };
  }

  const encontradas = (q
    ? pacientes.filter((p) => p.nombre.toLowerCase().includes(q) || (p.rut ?? "").toLowerCase().replace(/\./g, "").includes(q.replace(/\./g, "")))
    : pacientes
  ).slice(0, 30);

  const camposNueva = <CamposPacienteNueva />;

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <Link href="/panel" className="enlace inline-flex items-center gap-1 text-[15px]"><FlechaAtras className="size-4" />Agenda</Link>
        <h1 className="titulo mt-3">Nueva cita</h1>
        <p className="mt-1 text-[15px] text-slate-600">Agenda una hora para tu paciente en un bloque libre de tu horario, o en la hora que acordaron.</p>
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

      <Paso n={2} titulo="Prestación" hecho={conPrestacion}>
        {lista.length === 0 && (
          <p className="mb-3 text-[15px] text-slate-700">
            Aún no tienes prestaciones guardadas. Créalas en <Link className="enlace" href="/panel/servicios">Prestaciones</Link> o escribe una solo para esta cita.
          </p>
        )}
        <ul className="flex flex-wrap gap-2" aria-label="Tus prestaciones">
          {lista.map((s) => (
            <li key={s.id}>
              <Link
                href={url({ servicio: s.id, duracion: undefined })}
                scroll={false}
                aria-current={s.id === servicio?.id ? "true" : undefined}
                className={`chip gap-2 ${s.id === servicio?.id ? "chip-activo" : ""}`}
              >
                {s.nombre}
                <span className={`cifra text-sm ${s.id === servicio?.id ? "" : "text-slate-600"}`}>{s.duracion_min} min{s.precio != null ? ` · ${formatoPrecio(s.precio)}` : ""}</span>
              </Link>
            </li>
          ))}
          <li>
            <Link
              href={url({ servicio: "otra", duracion: String(duracionOtra) })}
              scroll={false}
              aria-current={otra ? "true" : undefined}
              className={`chip gap-1.5 ${otra ? "chip-activo" : "border-dashed"}`}
            >
              <span aria-hidden="true" className="text-lg leading-none">+</span>
              Otra prestación
            </Link>
          </li>
        </ul>
        {otra && (
          <PrestacionPersonalizada
            formId={FORM}
            duracion={duracionOtra}
            rutaBase={url({ duracion: undefined })}
            ejemplo="atención a domicilio"
          />
        )}
      </Paso>

      <Paso n={3} titulo="Día y hora">
        {!conPaciente || !conPrestacion ? (
          <p className="text-[15px] text-slate-600">Elige {!conPaciente ? "a tu paciente" : ""}{!conPaciente && !conPrestacion ? " y " : ""}{!conPrestacion ? "la prestación" : ""} para ver tus horas libres.</p>
        ) : (
          <div className="space-y-8">
          <ElegirLugar
            lugares={lugares.map((l) => ({ ...l, dias: diasDeLugar(horarios ?? [], l.id) }))}
            elegido={lugar?.id}
            titulo="Lugar"
            href={(l) => url({ lugar: l })}
          />
          <SelectorBloques
            supabase={supabase}
            servicioId={servicio?.id}
            lugarId={lugar?.id}
            duracion={otra ? duracionOtra : undefined}
            horaLibre={horaLibre}
            formId={FORM}
            fecha={fecha}
            diasConHorario={horariosLugar.map((h) => h.dia_semana)}
            rutaBase={url({ fecha: undefined })}
            accion={agendarDesdePanel}
            ocultos={{ paciente: esNueva ? "nueva" : elegida!.id, servicio: otra ? "otra" : servicio!.id, ...(otra ? { duracion: String(duracionOtra) } : {}), fecha }}
            textoBoton="Agendar cita"
            conMotivo
            etiquetaMotivo="Motivo de consulta (opcional)"
            ejemploMotivo={modulo.ejemplos.motivo}
            extra={esNueva ? camposNueva : undefined}
          />
          </div>
        )}
      </Paso>
    </div>
  );
}
