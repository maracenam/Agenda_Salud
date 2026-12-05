import type { Lugar } from "@/lib/lugares";

/** Campos de un lugar de atención. Los usan Horarios y lugares y el diálogo de Mi perfil. */
export function CamposLugar({ l }: { l?: Lugar }) {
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
