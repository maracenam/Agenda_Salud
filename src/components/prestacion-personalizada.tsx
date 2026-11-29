"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { DURACIONES } from "@/lib/hora-libre";

type Props = {
  /** Formulario de la cita al que pertenecen estos campos (están en otro paso de la página). */
  formId: string;
  duracion: number;
  /** URL de la página sin ?duracion=, para recalcular las horas libres al cambiarla. */
  rutaBase: string;
  ejemplo: string;
};

const textoDuracion = (m: number) => (m < 60 ? `${m} min` : m % 60 === 0 ? `${m / 60} h` : `${Math.floor(m / 60)} h ${m % 60} min`);

/** Prestación escrita en el momento: nombre, duración y precio propios para esta cita. */
export function PrestacionPersonalizada({ formId, duracion, rutaBase, ejemplo }: Props) {
  const router = useRouter();
  const [cargando, iniciar] = useTransition();
  const sep = rutaBase.includes("?") ? "&" : "?";

  return (
    <fieldset className="mt-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5">
      <legend className="sr-only">Otra prestación</legend>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_9.5rem_9.5rem]">
        <div>
          <label className="etiqueta" htmlFor="prest_nombre">Nombre</label>
          <input className="campo" id="prest_nombre" name="prest_nombre" form={formId} required minLength={2} maxLength={120} placeholder={`Por ejemplo, ${ejemplo}`} autoComplete="off" />
        </div>
        <div>
          <label className="etiqueta" htmlFor="prest_duracion">Duración</label>
          <select
            className="campo cifra"
            id="prest_duracion"
            value={duracion}
            aria-busy={cargando}
            onChange={(e) => {
              const v = e.target.value;
              iniciar(() => router.replace(`${rutaBase}${sep}duracion=${v}`, { scroll: false }));
            }}
          >
            {DURACIONES.map((m) => (
              <option key={m} value={m}>{textoDuracion(m)}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="etiqueta" htmlFor="prest_precio">Precio <span className="font-normal text-slate-500">(opcional)</span></label>
          <div className="relative">
            <span aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-500">$</span>
            <input className="campo cifra pl-7" id="prest_precio" name="prest_precio" form={formId} inputMode="numeric" maxLength={12} placeholder="25.000" autoComplete="off" />
          </div>
        </div>
      </div>
      <label className="mt-4 flex cursor-pointer items-start gap-3 text-[15px] text-slate-700">
        <input type="checkbox" name="prest_guardar" form={formId} className="mt-0.5 size-5 shrink-0 accent-marca-700" />
        <span>
          <span className="font-semibold text-tinta">Guardar en mis prestaciones</span>
          <span className="block text-sm text-slate-600">Para usarla de nuevo y que tus pacientes la puedan reservar. Si no, queda solo en esta cita.</span>
        </span>
      </label>
      <p className="mt-3 text-sm text-slate-600" aria-live="polite">
        {cargando ? "Buscando horas para esa duración…" : "El precio se propone al cobrar la cita y llega a Mis ingresos."}
      </p>
    </fieldset>
  );
}
