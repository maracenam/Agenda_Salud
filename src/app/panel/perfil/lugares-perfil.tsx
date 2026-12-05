"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Formulario } from "@/components/formulario";
import { CamposLugar } from "@/components/campos-lugar";
import { colorLugar, direccionLugar, MAX_LUGARES, type Lugar } from "@/lib/lugares";
import { guardarLugar } from "../acciones";

type Props = { lugares: Lugar[] };

/**
 * "Dónde atiendes" dentro de Mi perfil: agregar o editar un lugar en un diálogo, sin salir de
 * la página ni perder lo escrito en el perfil. Usa la misma tabla y la misma acción que
 * Horarios y lugares; archivar y marcar horarios se sigue haciendo allá.
 *
 * El diálogo va en un portal fuera del <form> del perfil (no se pueden anidar formularios).
 */
export function LugaresPerfil({ lugares }: Props) {
  const [editando, setEditando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const dialogo = useRef<HTMLDialogElement>(null);
  const lugar = editando && editando !== "nuevo" ? lugares.find((l) => l.id === editando) : undefined;

  useEffect(() => {
    const d = dialogo.current;
    if (editando && d && !d.open) d.showModal();
  }, [editando]);

  const cerrar = () => dialogo.current?.close();

  return (
    <div className="sm:col-span-2">
      <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
        {lugares.map((l) => (
          <li key={l.id} className="flex items-center gap-3 px-4 py-3">
            <span aria-hidden="true" className={`size-3 shrink-0 rounded-full ${colorLugar(l.color).punto}`} />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-tinta">{l.nombre}</span>
              <span className="block text-sm text-slate-600">{direccionLugar(l) || "Sin dirección. Agrégala para que tus pacientes sepan dónde llegar."}</span>
            </span>
            <button
              type="button"
              className="enlace min-h-11 shrink-0 cursor-pointer px-1 text-[15px] font-semibold"
              aria-label={`Editar ${l.nombre}`}
              onClick={() => {
                setAviso(null);
                setEditando(l.id);
              }}
            >
              Editar
            </button>
          </li>
        ))}
      </ul>
      {lugares.length < MAX_LUGARES && (
        <button
          type="button"
          className="mt-2 inline-flex min-h-11 cursor-pointer items-center gap-2 font-semibold text-marca-700"
          onClick={() => {
            setAviso(null);
            setEditando("nuevo");
          }}
        >
          <span aria-hidden="true" className="text-xl leading-none">+</span>
          Agregar otro lugar
        </button>
      )}
      <p role="status" className="mt-1 text-[15px] font-medium text-acento empty:hidden">{aviso}</p>
      <p className="mt-1 text-sm text-slate-600">
        Los días y horas de cada lugar se marcan en <Link className="enlace" href="/panel/horarios">Horarios y lugares</Link>. Lo que llevas escrito en tu perfil no se pierde si vas para allá.
      </p>

      {/* editando solo cambia tras un clic, así que el portal nunca se arma en el servidor. */}
      {editando &&
        createPortal(
          <dialog
            ref={dialogo}
            aria-labelledby="titulo-dialogo-lugar"
            onClose={() => setEditando(null)}
            className="m-auto max-h-[calc(100dvh-2rem)] w-[min(36rem,calc(100%-2rem))] overflow-y-auto rounded-xl border border-slate-200 bg-white p-0 text-tinta shadow-xl backdrop:bg-tinta/40"
          >
            <Formulario
              key={editando}
              action={guardarLugar}
              alGuardar={(r) => {
                const ok = r && typeof r === "object" && "ok" in r ? String((r as { ok: unknown }).ok) : "Lugar guardado.";
                setAviso(editando === "nuevo" ? `${ok} Ahora marca sus horarios en Horarios y lugares.` : ok);
                cerrar();
              }}
              className="space-y-4 p-5 sm:p-6"
            >
              <div className="flex items-start justify-between gap-4">
                <h2 id="titulo-dialogo-lugar" className="subtitulo">{lugar ? "Editar lugar" : "Agregar un lugar"}</h2>
                <button type="button" onClick={cerrar} aria-label="Cerrar" className="-mt-2 -mr-2 inline-flex size-11 cursor-pointer items-center justify-center rounded-full text-xl text-slate-600 hover:bg-slate-100">
                  <span aria-hidden="true">×</span>
                </button>
              </div>
              <input type="hidden" name="desde" value="perfil" />
              <CamposLugar l={lugar} />
              <div className="flex flex-wrap gap-2 pt-1">
                <button className="btn">{lugar ? "Guardar lugar" : "Agregar lugar"}</button>
                <button type="button" className="btn-sec" onClick={cerrar}>Cancelar</button>
              </div>
            </Formulario>
          </dialog>,
          document.body,
        )}
    </div>
  );
}
