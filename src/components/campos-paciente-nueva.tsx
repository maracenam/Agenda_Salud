"use client";

import { useState } from "react";
import { validarRut } from "@/lib/rut";

type Campo = "nombre" | "email" | "telefono" | "rut";

/** Mismas reglas que validarPacienteNueva en el servidor, para avisar antes de enviar. */
export function problemaCampo(campo: Campo, valor: string): string | null {
  const v = valor.trim();
  if (campo === "nombre") return v.replace(/\s+/g, " ").length < 3 ? "Escribe el nombre completo de tu paciente." : null;
  if (!v) return null;
  if (campo === "email") return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? null : "Revisa el correo: falta algo, por ejemplo nombre@correo.cl.";
  if (campo === "telefono") return /^\+?[\d\s()-]{8,20}$/.test(v) ? null : "Revisa el teléfono: solo números, con o sin +56.";
  return validarRut(v) ? null : "El RUT no es válido. Revisa el dígito verificador.";
}

function Entrada({ campo, etiqueta, opcional, ...props }: { campo: Campo; etiqueta: string; opcional?: boolean } & React.ComponentProps<"input">) {
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [tocado, setTocado] = useState(false);
  const idMensaje = `${campo}-error`;
  const revisar = (el: HTMLInputElement) => {
    const p = problemaCampo(campo, el.value);
    el.setCustomValidity(p ?? "");
    setMensaje(p);
    return p;
  };
  const visible = tocado && mensaje;
  return (
    <div>
      <label className="etiqueta" htmlFor={campo}>
        {etiqueta} {opcional && <span className="font-normal text-slate-500">(opcional)</span>}
      </label>
      <input
        className={`campo ${visible ? "border-red-700 focus:border-red-700 focus:ring-red-100" : ""}`}
        id={campo}
        name={campo}
        autoComplete="off"
        aria-invalid={visible ? true : undefined}
        aria-describedby={visible ? idMensaje : undefined}
        onBlur={(e) => {
          setTocado(true);
          revisar(e.currentTarget);
        }}
        onChange={(e) => revisar(e.currentTarget)}
        onInvalid={(e) => {
          setTocado(true);
          // Si el servidor dejó un mensaje propio (setCustomValidity), se muestra ese.
          setMensaje(e.currentTarget.validationMessage || revisar(e.currentTarget));
        }}
        {...props}
      />
      {visible && (
        <p id={idMensaje} className="mt-1.5 text-sm font-semibold text-red-800">{mensaje}</p>
      )}
    </div>
  );
}

/** Datos de una paciente nueva al agendar, con avisos junto a cada campo. */
export function CamposPacienteNueva() {
  return (
    <fieldset className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5">
      <legend className="px-1 text-lg font-bold">Datos de tu paciente</legend>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Entrada campo="nombre" etiqueta="Nombre completo" required minLength={3} maxLength={120} />
        </div>
        <Entrada campo="email" etiqueta="Correo" opcional type="email" maxLength={254} />
        <Entrada campo="telefono" etiqueta="Teléfono" opcional type="tel" inputMode="tel" maxLength={20} placeholder="+56 9 1234 5678" />
        <Entrada campo="rut" etiqueta="RUT" opcional maxLength={12} placeholder="12.345.678-5" />
      </div>
      <p className="text-sm text-slate-600">
        Con correo le llega la confirmación y el recordatorio, y puede crear su cuenta con ese correo para ver sus citas.
      </p>
    </fieldset>
  );
}
