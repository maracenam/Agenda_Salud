"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { Campo } from "@/lib/especialidades";
import { campoNuevo, COMUNES_ATENCION, COMUNES_FICHA, LIMITES, TIPOS, validarPlantilla, type Oculto, type Plantilla } from "@/lib/plantillas";
import { guardarPlantilla } from "../acciones";

type Seccion = "ficha" | "atencion";
type Borrador = Pick<Plantilla, "nombre" | "descripcion" | "ficha" | "atencion" | "ocultos">;
type Aviso = { tipo: "ok" | "error"; texto: string } | null;

const NOMBRE_SECCION: Record<Seccion, string> = { ficha: "la ficha", atencion: "cada atención" };
const nombreTipo = (t: Campo["tipo"]) => TIPOS.find((x) => x.tipo === t)?.nombre ?? t;

function detalleCampo(c: Campo) {
  if (c.tipo === "numero") return `${String(c.min).replace(".", ",")} a ${String(c.max).replace(".", ",")}${c.unidad ? ` ${c.unidad}` : ""}${c.paso === 0.1 ? ", con decimal" : ""}`;
  if (c.tipo === "opcion") return c.opciones.join(" · ");
  if (c.tipo === "texto") return (c.filas ?? 1) > 1 ? `Párrafo de ${c.filas} líneas` : "Una línea";
  return "Día, mes y año";
}

/** Ajustes de un campo según su tipo. */
function AjustesCampo({ c, id, ocupadas, cambiar }: { c: Campo; id: string; ocupadas: string[]; cambiar: (c: Campo) => void }) {
  const [opcionesTexto, setOpcionesTexto] = useState(c.tipo === "opcion" ? c.opciones.join("\n") : "");
  const cambiarTipo = (tipo: Campo["tipo"]) => {
    if (tipo === c.tipo) return;
    // Otro tipo = otro campo: lo escrito con el tipo anterior queda guardado como campo retirado.
    const nuevo = campoNuevo(tipo, c.etiqueta, [...ocupadas, c.clave]);
    cambiar(nuevo);
    if (nuevo.tipo === "opcion") setOpcionesTexto(nuevo.opciones.join("\n"));
  };
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div>
        <label className="etiqueta" htmlFor={`${id}-tipo`}>Tipo</label>
        <select className="campo" id={`${id}-tipo`} value={c.tipo} onChange={(e) => cambiarTipo(e.target.value as Campo["tipo"])}>
          {TIPOS.map((t) => <option key={t.tipo} value={t.tipo}>{t.nombre}</option>)}
        </select>
      </div>
      {c.tipo === "texto" && (
        <div>
          <label className="etiqueta" htmlFor={`${id}-filas`}>Alto</label>
          <select className="campo" id={`${id}-filas`} value={c.filas ?? 1} onChange={(e) => cambiar({ ...c, filas: Number(e.target.value) })}>
            <option value={1}>Una línea</option>
            <option value={2}>Párrafo corto (2 líneas)</option>
            <option value={3}>Párrafo (3 líneas)</option>
            <option value={5}>Texto largo (5 líneas)</option>
          </select>
        </div>
      )}
      {c.tipo === "numero" && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="etiqueta" htmlFor={`${id}-min`}>Mínimo</label>
              <input className="campo" id={`${id}-min`} type="number" inputMode="decimal" value={c.min} onChange={(e) => cambiar({ ...c, min: e.target.valueAsNumber })} />
            </div>
            <div>
              <label className="etiqueta" htmlFor={`${id}-max`}>Máximo</label>
              <input className="campo" id={`${id}-max`} type="number" inputMode="decimal" value={c.max} onChange={(e) => cambiar({ ...c, max: e.target.valueAsNumber })} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="etiqueta" htmlFor={`${id}-unidad`}>Unidad</label>
              <input className="campo" id={`${id}-unidad`} maxLength={LIMITES.unidad} placeholder="kg, cm, %" value={c.unidad ?? ""} onChange={(e) => cambiar({ ...c, unidad: e.target.value || undefined })} />
            </div>
            <div>
              <label className="etiqueta" htmlFor={`${id}-paso`}>Decimales</label>
              <select className="campo" id={`${id}-paso`} value={c.paso === 0.1 ? "0.1" : "1"} onChange={(e) => cambiar({ ...c, paso: e.target.value === "0.1" ? 0.1 : undefined })}>
                <option value="1">Sin decimal</option>
                <option value="0.1">Con un decimal</option>
              </select>
            </div>
          </div>
        </>
      )}
      {c.tipo === "opcion" && (
        <div className="sm:col-span-2">
          <label className="etiqueta" htmlFor={`${id}-opciones`}>Opciones <span className="font-normal text-slate-500">(una por línea)</span></label>
          <textarea
            className="campo"
            id={`${id}-opciones`}
            rows={Math.min(8, Math.max(3, opcionesTexto.split("\n").length + 1))}
            value={opcionesTexto}
            onChange={(e) => {
              setOpcionesTexto(e.target.value);
              cambiar({ ...c, opciones: e.target.value.split("\n").map((o) => o.trim()).filter(Boolean).slice(0, LIMITES.opciones) });
            }}
          />
        </div>
      )}
    </div>
  );
}

function FilaCampo({
  c,
  i,
  total,
  seccion,
  abierto,
  alternar,
  cambiar,
  mover,
  quitar,
  ocupadas,
}: {
  ocupadas: string[];
  c: Campo;
  i: number;
  total: number;
  seccion: Seccion;
  abierto: boolean;
  alternar: () => void;
  cambiar: (c: Campo) => void;
  mover: (d: -1 | 1) => void;
  quitar: () => void;
}) {
  const id = `${seccion}-${c.clave}`;
  return (
    <li className={`bg-white ${abierto ? "ring-2 ring-marca-200 ring-inset" : ""}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
        <div className="flex flex-col" role="group" aria-label={`Mover ${c.etiqueta || "campo"}`}>
          <button type="button" className="grid h-6 w-8 place-items-center rounded text-slate-500 hover:bg-slate-100 hover:text-tinta disabled:opacity-30" disabled={i === 0} onClick={() => mover(-1)} aria-label={`Subir ${c.etiqueta}`}>
            <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 10l4-4 4 4" /></svg>
          </button>
          <button type="button" className="grid h-6 w-8 place-items-center rounded text-slate-500 hover:bg-slate-100 hover:text-tinta disabled:opacity-30" disabled={i === total - 1} onClick={() => mover(1)} aria-label={`Bajar ${c.etiqueta}`}>
            <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4" /></svg>
          </button>
        </div>
        <div className="min-w-0 flex-1 basis-44">
          <label className="sr-only" htmlFor={`${id}-etiqueta`}>Nombre del campo</label>
          <input
            className="campo min-h-10 py-1.5 font-semibold"
            id={`${id}-etiqueta`}
            value={c.etiqueta}
            maxLength={LIMITES.etiqueta}
            onChange={(e) => cambiar({ ...c, etiqueta: e.target.value })}
          />
          <p className="mt-1 truncate text-sm text-slate-600">
            <span className="font-semibold text-slate-700">{nombreTipo(c.tipo)}</span> · {detalleCampo(c)}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" className="btn-peligro text-tinta hover:bg-marca-50" aria-expanded={abierto} aria-controls={`${id}-ajustes`} onClick={alternar}>
            {abierto ? "Listo" : "Ajustes"}
          </button>
          <button type="button" className="btn-peligro" onClick={quitar} aria-label={`Quitar ${c.etiqueta}`}>Quitar</button>
        </div>
      </div>
      {abierto && (
        <div id={`${id}-ajustes`} className="border-t border-slate-200 bg-slate-50 px-4 py-4">
          <AjustesCampo c={c} id={id} ocupadas={ocupadas} cambiar={cambiar} />
        </div>
      )}
    </li>
  );
}

function AgregarCampo({ seccion, ocupadas, lleno, agregar }: { seccion: Seccion; ocupadas: string[]; lleno: boolean; agregar: (c: Campo) => void }) {
  const [etiqueta, setEtiqueta] = useState("");
  const [tipo, setTipo] = useState<Campo["tipo"]>("texto");
  const id = `nuevo-${seccion}`;
  const enviar = () => {
    const t = etiqueta.trim();
    if (!t) return;
    agregar(campoNuevo(tipo, t, ocupadas));
    setEtiqueta("");
  };
  return (
    <div className="grid gap-3 border-t border-dashed border-slate-300 bg-hormigon px-4 py-4 sm:grid-cols-[minmax(0,1fr)_11rem_auto] sm:items-end">
      <div>
        <label className="etiqueta" htmlFor={`${id}-etiqueta`}>Nuevo campo en {NOMBRE_SECCION[seccion]}</label>
        <input
          className="campo"
          id={`${id}-etiqueta`}
          value={etiqueta}
          maxLength={LIMITES.etiqueta}
          placeholder={seccion === "ficha" ? "Por ejemplo, Grupo sanguíneo" : "Por ejemplo, Frecuencia cardiaca"}
          onChange={(e) => setEtiqueta(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              enviar();
            }
          }}
          disabled={lleno}
        />
      </div>
      <div>
        <label className="etiqueta" htmlFor={`${id}-tipo`}>Tipo</label>
        <select className="campo" id={`${id}-tipo`} value={tipo} onChange={(e) => setTipo(e.target.value as Campo["tipo"])} disabled={lleno}>
          {TIPOS.map((t) => <option key={t.tipo} value={t.tipo}>{t.nombre}</option>)}
        </select>
      </div>
      <button type="button" className="btn-sec" onClick={enviar} disabled={lleno || !etiqueta.trim()}>Agregar campo</button>
      {lleno && <p className="text-sm text-slate-600 sm:col-span-3">Llegaste al máximo de campos para esta sección.</p>}
    </div>
  );
}

function Linea({ t, alto = 1 }: { t: string; alto?: number }) {
  return (
    <div>
      <p className="text-[13px] font-semibold text-slate-700">{t}</p>
      <div className="mt-1 rounded-md border border-slate-300 bg-white" style={{ height: alto > 1 ? 18 * alto + 12 : 30 }} />
    </div>
  );
}

/** Vista previa compacta de cómo queda la ficha. */
function Vista({ b }: { b: Borrador }) {
  const ver = (o: Oculto) => !b.ocultos.includes(o);
  return (
    <div className="space-y-5 p-5">
      {b.ficha.length > 0 && (
        <div className="grid grid-cols-4 gap-2.5">
          {b.ficha.map((c) => (
            <div key={c.clave} className={c.tipo === "texto" && (c.filas ?? 1) > 1 ? "col-span-4" : c.tipo === "numero" && c.etiqueta.length <= 10 && !c.unidad ? "col-span-1" : "col-span-2"}>
              <Linea t={`${c.etiqueta || "Sin nombre"}${c.tipo === "numero" && c.unidad ? ` (${c.unidad})` : ""}`} alto={c.tipo === "texto" ? c.filas ?? 1 : 1} />
            </div>
          ))}
        </div>
      )}
      <div className={`space-y-2.5 ${b.ficha.length ? "border-t border-slate-200 pt-4" : ""}`}>
        <p className="text-sm font-bold text-marca-800">Antecedentes</p>
        {ver("ficha.antecedentes") && <Linea t="Mórbidos y quirúrgicos" alto={2} />}
        <Linea t="Alergias" />
        {ver("ficha.medicamentos") && <Linea t="Medicamentos en uso" />}
      </div>
      {(ver("ficha.diagnostico") || ver("ficha.tratamiento") || ver("ficha.observaciones")) && (
        <div className="space-y-2.5 border-t border-slate-200 pt-4">
          <p className="text-sm font-bold text-marca-800">Estado actual</p>
          {ver("ficha.diagnostico") && <Linea t="Diagnóstico" alto={2} />}
          {ver("ficha.tratamiento") && <Linea t="Tratamiento" alto={2} />}
          {ver("ficha.observaciones") && <Linea t="Observaciones" alto={2} />}
        </div>
      )}
      <div className="space-y-2.5 border-t border-slate-200 pt-4">
        <p className="text-sm font-bold text-marca-800">Cada atención</p>
        <Linea t="Motivo de consulta" />
        {b.atencion.length > 0 && (
          <div className="grid grid-cols-2 gap-2.5">
            {b.atencion.map((c) => <Linea key={c.clave} t={`${c.etiqueta || "Sin nombre"}${c.tipo === "numero" && c.unidad ? ` (${c.unidad})` : ""}`} />)}
          </div>
        )}
        {ver("atencion.diagnostico") && <Linea t="Diagnóstico" alto={2} />}
        {ver("atencion.indicaciones") && <Linea t="Indicaciones" alto={2} />}
        {ver("atencion.notas") && <Linea t="Notas de evolución" alto={3} />}
      </div>
    </div>
  );
}

export function EditorPlantilla({ id, inicial, activa, volver }: { id: string; inicial: Borrador; activa: boolean; volver: string | null }) {
  const [b, setB] = useState<Borrador>(inicial);
  const [guardado, setGuardado] = useState(() => JSON.stringify(inicial));
  const [abierto, setAbierto] = useState<string | null>(null);
  const [quitado, setQuitado] = useState<{ seccion: Seccion; i: number; c: Campo } | null>(null);
  const [aviso, setAviso] = useState<Aviso>(null);
  const [anuncio, setAnuncio] = useState("");
  const [guardando, iniciar] = useTransition();
  const avisoRef = useRef<HTMLParagraphElement>(null);

  const cambios = JSON.stringify(b) !== guardado;
  const problema = useMemo(() => {
    const v = validarPlantilla(b);
    return "error" in v ? v.error : null;
  }, [b]);

  useEffect(() => {
    if (!cambios) return;
    const antes = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", antes);
    return () => window.removeEventListener("beforeunload", antes);
  }, [cambios]);

  const set = (cambio: Partial<Borrador>) => {
    setB((x) => ({ ...x, ...cambio }));
    setAviso(null);
  };
  const lista = (s: Seccion) => b[s];
  const cambiarCampo = (s: Seccion, i: number, c: Campo) => {
    const antes = lista(s)[i];
    set({ [s]: lista(s).map((x, j) => (j === i ? c : x)) });
    if (antes.clave !== c.clave && abierto === `${s}-${antes.clave}`) setAbierto(`${s}-${c.clave}`);
  };
  const mover = (s: Seccion, i: number, d: -1 | 1) => {
    const l = [...lista(s)];
    const j = i + d;
    if (j < 0 || j >= l.length) return;
    [l[i], l[j]] = [l[j], l[i]];
    set({ [s]: l });
    setAnuncio(`${l[j].etiqueta} quedó en el lugar ${j + 1} de ${l.length}.`);
  };
  const quitar = (s: Seccion, i: number) => {
    const c = lista(s)[i];
    set({ [s]: lista(s).filter((_, j) => j !== i) });
    setQuitado({ seccion: s, i, c });
    if (abierto === `${s}-${c.clave}`) setAbierto(null);
  };
  const deshacer = () => {
    if (!quitado) return;
    const l = [...lista(quitado.seccion)];
    l.splice(Math.min(quitado.i, l.length), 0, quitado.c);
    set({ [quitado.seccion]: l });
    setQuitado(null);
  };
  const agregar = (s: Seccion, c: Campo) => {
    set({ [s]: [...lista(s), c] });
    setAnuncio(`Agregaste ${c.etiqueta} a ${NOMBRE_SECCION[s]}.`);
    if (c.tipo !== "texto") setAbierto(`${s}-${c.clave}`);
  };
  const alternarOculto = (o: Oculto) => set({ ocultos: b.ocultos.includes(o) ? b.ocultos.filter((x) => x !== o) : [...b.ocultos, o] });

  const guardar = () => {
    if (problema) {
      setAviso({ tipo: "error", texto: problema });
      return;
    }
    iniciar(async () => {
      const r = await guardarPlantilla(id, b);
      if ("error" in r) {
        setAviso({ tipo: "error", texto: r.error });
        requestAnimationFrame(() => avisoRef.current?.focus());
      } else {
        setGuardado(JSON.stringify(b));
        setQuitado(null);
        setAviso({ tipo: "ok", texto: r.ok });
      }
    });
  };

  const seccion = (s: Seccion, titulo: string, ayuda: string, max: number) => (
    <section aria-labelledby={`titulo-${s}`} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="border-b border-slate-200 px-4 py-4 sm:px-5">
        <h2 id={`titulo-${s}`} className="subtitulo">{titulo}</h2>
        <p className="text-sm text-slate-600">{ayuda}</p>
      </div>
      {lista(s).length === 0 ? (
        <p className="px-5 py-5 text-[15px] text-slate-600">Sin campos propios. Agrega el primero abajo.</p>
      ) : (
        <ol className="divide-y divide-slate-200">
          {lista(s).map((c, i) => (
            <FilaCampo
              key={c.clave}
              c={c}
              i={i}
              total={lista(s).length}
              seccion={s}
              abierto={abierto === `${s}-${c.clave}`}
              alternar={() => setAbierto(abierto === `${s}-${c.clave}` ? null : `${s}-${c.clave}`)}
              cambiar={(n) => cambiarCampo(s, i, n)}
              mover={(d) => mover(s, i, d)}
              quitar={() => quitar(s, i)}
              ocupadas={lista(s).map((x) => x.clave)}
            />
          ))}
        </ol>
      )}
      <AgregarCampo seccion={s} ocupadas={lista(s).map((c) => c.clave)} lleno={lista(s).length >= max} agregar={(c) => agregar(s, c)} />
    </section>
  );

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-6">
        <section className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 sm:p-5">
          <div>
            <label className="etiqueta" htmlFor="nombre">Nombre de la plantilla</label>
            <input className="campo" id="nombre" value={b.nombre} maxLength={LIMITES.nombre} onChange={(e) => set({ nombre: e.target.value })} />
          </div>
          <div>
            <label className="etiqueta" htmlFor="descripcion">Para qué la usas <span className="font-normal text-slate-500">(opcional)</span></label>
            <input className="campo" id="descripcion" value={b.descripcion} maxLength={LIMITES.descripcion} placeholder="Por ejemplo, controles de embarazo" onChange={(e) => set({ descripcion: e.target.value })} />
          </div>
        </section>

        {quitado && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amarillo-oscuro bg-[#fff6d6] px-4 py-3" role="status">
            <p className="text-[15px] text-tinta">
              Quitaste <strong>{quitado.c.etiqueta}</strong>. Lo que ya escribiste en ese campo sigue guardado en cada ficha.
            </p>
            <button type="button" className="btn-sec min-h-10" onClick={deshacer}>Deshacer</button>
          </div>
        )}

        {seccion("ficha", "Campos de la ficha", "Se llenan una vez por paciente y se actualizan cuando cambian.", LIMITES.camposFicha)}
        {seccion("atencion", "Lo que mides en cada atención", "Aparecen al registrar cada atención y quedan en el historial.", LIMITES.camposAtencion)}

        <section aria-labelledby="titulo-comunes" className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-4 py-4 sm:px-5">
            <h2 id="titulo-comunes" className="subtitulo">Campos comunes</h2>
            <p className="text-sm text-slate-600">Desmarca los que no uses. Alergias y motivo de consulta siempre están, por seguridad.</p>
          </div>
          <div className="grid gap-6 p-4 sm:grid-cols-2 sm:p-5">
            {([
              ["Ficha", "ficha", COMUNES_FICHA],
              ["Cada atención", "atencion", COMUNES_ATENCION],
            ] as const).map(([titulo, pre, comunes]) => (
              <fieldset key={pre}>
                <legend className="mb-2 text-sm font-bold text-slate-700">{titulo}</legend>
                <ul className="space-y-1">
                  {comunes.map((c) => {
                    const o = `${pre}.${c.clave}` as Oculto;
                    return (
                      <li key={o}>
                        <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-slate-50">
                          <input type="checkbox" className="size-5 accent-marca-700" checked={!b.ocultos.includes(o)} onChange={() => alternarOculto(o)} />
                          <span className="text-[15px]">{c.etiqueta}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </fieldset>
            ))}
          </div>
        </section>

        <div className={`sticky bottom-0 z-20 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 sm:mx-0 sm:rounded-xl sm:border ${cambios ? "border-marca-200 bg-marca-50" : "border-slate-200 bg-white"}`}>
          <p ref={avisoRef} tabIndex={-1} className="min-w-0 flex-1 basis-56 text-sm font-medium text-slate-700 focus:outline-none" role="status">
            {aviso ? (
              <span className={aviso.tipo === "error" ? "text-red-800" : "text-acento"}>{aviso.texto}</span>
            ) : cambios ? (
              problema ? <span className="text-red-800">{problema}</span> : "Tienes cambios sin guardar."
            ) : activa ? (
              "Esta plantilla está en uso en tus fichas."
            ) : (
              "Sin cambios."
            )}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {volver && !cambios && <a className="btn-sec" href={volver}>Volver a la ficha</a>}
            <button type="button" className="btn" onClick={guardar} disabled={guardando || !cambios}>
              {guardando ? "Guardando…" : "Guardar plantilla"}
            </button>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">{anuncio}</p>
      </div>

      <aside aria-labelledby="titulo-vista" className="min-w-0 self-start rounded-xl border border-slate-200 bg-hormigon xl:sticky xl:top-6">
        <div className="border-b border-slate-200 bg-white px-5 py-4">
          <h2 id="titulo-vista" className="subtitulo">Así se verá</h2>
          <p className="text-sm text-slate-600">Vista previa con tus cambios, antes de guardar.</p>
        </div>
        <Vista b={b} />
      </aside>
    </div>
  );
}
