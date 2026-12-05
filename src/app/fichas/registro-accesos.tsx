import { describirAcceso, esDeTercero, quienAccedio, type Acceso } from "@/lib/accesos";
import { formatoFechaCorta, formatoHora } from "@/lib/fechas";

/** Ley 20.584: quién abrió o escribió la ficha, cuándo y en calidad de qué. */
export function RegistroAccesos({ accesos, yo, conFicha = true, vacio }: { accesos: Acceso[]; yo: string; conFicha?: boolean; vacio: string }) {
  if (!accesos.length)
    return <p className="rounded-xl border border-dashed border-slate-300 bg-white px-5 py-6 text-[15px] text-slate-600">{vacio}</p>;
  return (
    <ol className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white" aria-label="Registro de accesos">
      {accesos.map((a, i) => {
        const q = quienAccedio(a, yo);
        return (
          <li key={i} className={`grid gap-x-4 gap-y-0.5 px-5 py-3 sm:grid-cols-[9rem_minmax(0,1fr)] ${esDeTercero(a) ? "bg-marca-50" : ""}`}>
            <p className="cifra text-sm font-semibold whitespace-nowrap text-slate-600"><time dateTime={a.en}>{formatoFechaCorta(a.en)} · {formatoHora(a.en)}</time></p>
            <div className="min-w-0 text-[15px]">
              <p>
                <span className="font-semibold">{q.nombre}</span>
                <span className="text-slate-600"> · {q.calidad}</span>
              </p>
              <p className="text-slate-700">
                {describirAcceso(a)}
                {conFicha && a.profesional_nombre && a.accion !== "autorizar" && a.accion !== "revocar" && a.accion !== "aceptar" && (
                  <span className="text-slate-600"> de {a.profesional_nombre}</span>
                )}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
