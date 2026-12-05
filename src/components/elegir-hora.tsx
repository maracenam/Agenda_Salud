"use client";

import { useEffect, useId, useRef, useState } from "react";
import { horaDeMinutos } from "@/lib/fechas";
import { impedimento, minutosDe, revisarHoraLibre, type Rango } from "@/lib/hora-libre";

export type ContextoHoraLibre = {
  duracion: number;
  /** Rangos del horario de atención de ese día, en minutos. */
  horarios: Rango[];
  /** Citas no canceladas de ese día. */
  citas: Rango[];
  bloqueos: Rango[];
  /** Minuto actual si el día es hoy; null si es otro día. */
  ahora: number | null;
};

type Props = {
  bloques: { inicio: string; etiqueta: string }[];
  /** Si viene, se ofrece "Otra hora" con avisos en vivo. */
  horaLibre?: ContextoHoraLibre;
  /** Inicio que viene marcado; si ya no está libre, no se marca nada. */
  elegida?: string;
};

/** Grilla de horas libres y, en el panel, la opción de escribir otra hora. */
export function ElegirHora({ bloques, horaLibre, elegida }: Props) {
  const [otra, setOtra] = useState(bloques.length === 0);
  const [hora, setHora] = useState("");
  const campo = useRef<HTMLInputElement>(null);
  const idAviso = useId();

  const min = minutosDe(hora);
  const rev = horaLibre && min != null ? revisarHoraLibre({ ...horaLibre, inicio: min }) : null;
  const problema = rev ? impedimento(rev, horaDeMinutos) : null;

  // El navegador no deja enviar el formulario mientras la hora choque o ya haya pasado.
  useEffect(() => {
    campo.current?.setCustomValidity(problema ?? "");
  }, [problema, otra]);

  const horarioDelDia = horaLibre?.horarios.map((h) => `${horaDeMinutos(h.ini)} a ${horaDeMinutos(h.fin)}`).join(" y ");

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-5">
        {bloques.map((b, i) => (
          <label
            key={b.inicio}
            className="cursor-pointer overflow-hidden rounded-full border-2 border-transparent bg-acento-claro py-3 text-center text-acento transition-colors hover:border-acento has-checked:-rotate-3 has-checked:border-tinta has-checked:bg-amarillo has-checked:text-tinta has-focus-visible:outline-3 has-focus-visible:outline-amarillo"
          >
            <input type="radio" name="inicio" value={b.inicio} required className="sr-only" defaultChecked={b.inicio === elegida} onChange={() => setOtra(false)} />
            <span className="cifra tablero-cifra text-lg" style={{ "--i": i } as React.CSSProperties}>{b.etiqueta}</span>
          </label>
        ))}
        {horaLibre && (
          <label
            className={`cursor-pointer rounded-full border-2 border-dashed py-3 text-center font-semibold transition-colors has-focus-visible:outline-3 has-focus-visible:outline-amarillo ${
              otra ? "border-tinta bg-white text-tinta" : "border-slate-300 bg-white text-slate-700 hover:border-marca-600 hover:text-marca-800"
            } ${bloques.length === 0 ? "sr-only" : ""}`}
          >
            <input
              type="radio"
              name="inicio"
              value="otra"
              required
              className="sr-only"
              defaultChecked={bloques.length === 0}
              onChange={() => {
                setOtra(true);
                requestAnimationFrame(() => campo.current?.focus());
              }}
            />
            <span className="text-[17px]">Otra hora</span>
          </label>
        )}
      </div>

      {horaLibre && otra && (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5">
          <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
            <div>
              <label className="etiqueta" htmlFor="hora_libre">Hora de inicio</label>
              <input
                ref={campo}
                id="hora_libre"
                name="hora_libre"
                type="time"
                step={300}
                required
                value={hora}
                onChange={(e) => setHora(e.target.value)}
                aria-describedby={idAviso}
                className="campo cifra w-36 text-lg"
              />
            </div>
            {rev && !problema && (
              <p className="pb-2.5 text-[15px] text-slate-700">
                Termina a las <span className="cifra">{horaDeMinutos(rev.fin)}</span> ({horaLibre.duracion} min).
              </p>
            )}
          </div>

          <div id={idAviso} aria-live="polite" className="mt-3 space-y-2 empty:hidden">
            {problema ? (
              <p role="alert" className="text-[15px] font-semibold text-red-800">{problema}</p>
            ) : rev ? (
              <>
                {rev.fueraHorario && (
                  <p className="rounded-lg bg-alerta-claro px-3 py-2 text-[15px] text-alerta">
                    {horaLibre.horarios.length === 0
                      ? "Este día no atiendes según tu horario. La cita se agenda igual."
                      : `Queda fuera de tu horario de este día (${horarioDelDia}). La cita se agenda igual.`}
                  </p>
                )}
                {rev.bloqueo && (
                  <p className="rounded-lg bg-alerta-claro px-3 py-2 text-[15px] text-alerta">Cae sobre un bloqueo de tu agenda. La cita se agenda igual.</p>
                )}
              </>
            ) : null}
          </div>

          {horaLibre.citas.length > 0 ? (
            <div className="mt-4">
              <p className="text-sm font-semibold text-slate-700">Ya tienes citas ese día</p>
              <ul className="mt-1.5 flex flex-wrap gap-1.5">
                {horaLibre.citas.map((c) => (
                  <li key={`${c.ini}-${c.fin}`} className="cifra rounded-md bg-white px-2 py-1 text-sm text-slate-700 ring-1 ring-slate-200">
                    {horaDeMinutos(c.ini)} a {horaDeMinutos(c.fin)}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="mt-3 text-sm text-slate-600">No tienes otras citas ese día.</p>
          )}
        </div>
      )}
    </div>
  );
}
