import { Formulario } from "@/components/formulario";
import { colorLugar, direccionLugar, MAX_LUGARES, textoDias, type Lugar } from "@/lib/lugares";
import { archivarLugar, guardarLugar } from "../acciones";

type Props = {
  lugares: (Lugar & { activo: boolean })[];
  /** Minutos por semana y días de atención de cada lugar, según la semana guardada. */
  uso: Map<string, { minutos: number; dias: number[] }>;
};

const horas = (min: number) => {
  const h = min / 60;
  return Number.isInteger(h) ? String(h) : h.toFixed(1).replace(".", ",");
};

function CamposLugar({ l }: { l?: Lugar }) {
  const k = l?.id ?? "nuevo";
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {l && <input type="hidden" name="lugar" value={l.id} />}
      <div className="sm:col-span-2">
        <label className="etiqueta" htmlFor={`lugar-nombre-${k}`}>Nombre del lugar</label>
        <input className="campo" id={`lugar-nombre-${k}`} name="nombre" required maxLength={60} defaultValue={l?.nombre} placeholder="Centro Médico Norte" />
      </div>
      <div>
        <label className="etiqueta" htmlFor={`lugar-direccion-${k}`}>Dirección</label>
        <input className="campo" id={`lugar-direccion-${k}`} name="direccion" maxLength={200} defaultValue={l?.direccion ?? ""} placeholder="Av. Providencia 1234, of. 56" />
      </div>
      <div>
        <label className="etiqueta" htmlFor={`lugar-comuna-${k}`}>Comuna</label>
        <input className="campo" id={`lugar-comuna-${k}`} name="comuna" maxLength={80} defaultValue={l?.comuna ?? ""} placeholder="Providencia" />
      </div>
      <div className="sm:col-span-2">
        <label className="etiqueta" htmlFor={`lugar-indicaciones-${k}`}>
          Cómo llegar <span className="font-normal text-slate-500">(opcional, lo ven tus pacientes)</span>
        </label>
        <input className="campo" id={`lugar-indicaciones-${k}`} name="indicaciones" maxLength={300} defaultValue={l?.indicaciones ?? ""} placeholder="Piso 3, preguntar en recepción" />
      </div>
    </div>
  );
}

/** CU-16: los lugares donde atiende la profesional. Cada uno tiene sus franjas en la semana tipo. */
export function LugaresAtencion({ lugares, uso }: Props) {
  const vigentes = lugares.filter((l) => l.activo);
  const archivados = lugares.filter((l) => !l.activo);
  const varios = vigentes.length > 1;

  return (
    <section aria-labelledby="titulo-lugares" className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-slate-200 px-4 py-4 sm:px-5">
        <h2 id="titulo-lugares" className="subtitulo">Dónde atiendes</h2>
        <p className="text-sm text-slate-600">
          {varios ? `${vigentes.length} lugares. Cada franja de la semana dice en cuál estás.` : "¿Atiendes en más de un lugar? Agrégalo y marca qué días estás ahí."}
        </p>
      </div>

      <ul className="divide-y divide-slate-200">
        {vigentes.map((l) => {
          const u = uso.get(l.id);
          const color = colorLugar(l.color);
          return (
            <li key={l.id} className="px-4 py-3 sm:px-5">
              <details className="group">
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1 rounded-lg py-1 [&::-webkit-details-marker]:hidden">
                  <span aria-hidden="true" className={`size-3 shrink-0 rounded-full ${color.punto}`} />
                  <span className="min-w-0 flex-1 basis-48">
                    <span className="block font-semibold text-tinta">{l.nombre}</span>
                    <span className="block text-sm text-slate-600">{direccionLugar(l) || "Sin dirección. Agrégala para que tus pacientes sepan dónde llegar."}</span>
                  </span>
                  <span className="cifra text-sm text-slate-600">
                    {u && u.minutos > 0 ? `${textoDias(u.dias)} · ${horas(u.minutos)} h` : "Sin franjas aún"}
                  </span>
                  <span className="text-sm font-semibold text-marca-700 group-open:hidden">Editar</span>
                  <span className="hidden text-sm font-semibold text-marca-700 group-open:inline">Cerrar</span>
                </summary>
                <div className="mt-3 space-y-3 rounded-lg bg-slate-50 p-4">
                  <Formulario action={guardarLugar} className="space-y-3">
                    <CamposLugar l={l} />
                    <button className="btn">Guardar lugar</button>
                  </Formulario>
                  {varios && (
                    <form action={archivarLugar} className="border-t border-slate-200 pt-3">
                      <input type="hidden" name="lugar" value={l.id} />
                      <input type="hidden" name="activo" value="false" />
                      <button className="btn-peligro -ml-3">Archivar este lugar</button>
                      <p className="text-[13px] text-slate-600">Primero quita o mueve sus franjas. Las citas pasadas conservan la dirección.</p>
                    </form>
                  )}
                </div>
              </details>
            </li>
          );
        })}
      </ul>

      {vigentes.length < MAX_LUGARES && (
        <details className="group border-t border-slate-200 px-4 py-3 sm:px-5" id="agregar-lugar">
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold text-marca-700 [&::-webkit-details-marker]:hidden">
            <span aria-hidden="true" className="text-xl leading-none">+</span>
            Agregar otro lugar
          </summary>
          <Formulario action={guardarLugar} limpiarAlGuardar className="mt-2 space-y-3 rounded-lg bg-slate-50 p-4">
            <CamposLugar />
            <button className="btn">Agregar lugar</button>
          </Formulario>
        </details>
      )}

      {archivados.length > 0 && (
        <div className="border-t border-slate-200 px-4 py-3 text-sm text-slate-600 sm:px-5">
          <p className="font-semibold text-slate-700">Archivados</p>
          <ul className="mt-1 space-y-1">
            {archivados.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>{l.nombre}{direccionLugar(l) ? `, ${direccionLugar(l)}` : ""}</span>
                <form action={archivarLugar}>
                  <input type="hidden" name="lugar" value={l.id} />
                  <input type="hidden" name="activo" value="true" />
                  <button className="enlace min-h-9 cursor-pointer text-sm">Reactivar</button>
                </form>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
