"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { guardarSemana } from "../acciones";
import {
  ORDEN_SEMANA,
  PASO,
  aHora,
  aMinutos,
  cabe,
  copiarDia,
  delDia,
  estirar,
  firma,
  franjaNueva,
  minutosSemana,
  mover,
  rangoVisible,
  redondear,
  reemplazar,
  repetir,
  minutosPorLugar,
  type Franja,
} from "@/lib/semana";
import { colorLugar } from "@/lib/lugares";

export type LugarEditor = { id: string; nombre: string; color: number };

const DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const CORTO = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

type Tipo = "crear" | "mover" | "inicio" | "fin";
type Arrastre = {
  tipo: Tipo;
  id?: string;
  dia: number;
  ancla: number;
  x0: number;
  y0: number;
  movido: boolean;
  tactil: boolean;
};
type Previa = { franja: Franja; valida: boolean };
type Aviso = { tipo: "ok" | "error"; texto: string } | null;

const horas = (min: number) => {
  const h = min / 60;
  return Number.isInteger(h) ? String(h) : h.toFixed(1).replace(".", ",");
};

let contador = 0;
const nuevoId = () => `nueva-${++contador}`;

export function EditorSemana({ iniciales, lugares = [] }: { iniciales: Franja[]; lugares?: LugarEditor[] }) {
  const [franjas, setFranjas] = useState<Franja[]>(iniciales);
  // CU-16: lugar donde caen las franjas nuevas ("pincel"). Con un solo lugar no se muestra nada.
  const [pincelId, setPincel] = useState<string | undefined>(lugares[0]?.id);
  const pincel = lugares.find((l) => l.id === pincelId) ?? lugares[0];
  const varios = lugares.length > 1;
  const lugarDe = useCallback((f: Pick<Franja, "lugar">) => lugares.find((l) => l.id === f.lugar) ?? lugares[0], [lugares]);
  const [historial, setHistorial] = useState<Franja[][]>([]);
  const [guardadas, setGuardadas] = useState<Franja[]>(iniciales);
  const base = useMemo(() => firma(guardadas), [guardadas]);
  const [sel, setSel] = useState<string | null>(null);
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [aviso, setAviso] = useState<Aviso>(null);
  const [anuncio, setAnuncio] = useState("");
  const [guardando, iniciarGuardado] = useTransition();

  const columnas = useRef<(HTMLDivElement | null)[]>([]);
  const arrastre = useRef<Arrastre | null>(null);
  // El clic que el navegador dispara al terminar un arrastre no debe crear otra franja.
  const finArrastre = useRef(0);
  // El último estado, para los manejadores que viven fuera del render (window).
  const vivo = useRef({ franjas, previa });
  useEffect(() => {
    vivo.current = { franjas, previa };
  });

  const cambios = firma(franjas) !== base;
  const rango = useMemo(() => rangoVisible(franjas), [franjas]);
  const largo = rango.hasta - rango.desde;
  const seleccionada = franjas.find((f) => f.id === sel) ?? null;

  const aplicar = useCallback((nuevas: Franja[], texto?: string) => {
    setHistorial((h) => [...h.slice(-49), vivo.current.franjas]);
    setFranjas(nuevas);
    setAviso(null);
    if (texto) setAnuncio(texto);
  }, []);

  const deshacer = useCallback(() => {
    setHistorial((h) => {
      if (!h.length) return h;
      setFranjas(h[h.length - 1]);
      return h.slice(0, -1);
    });
    setAnuncio("Cambio deshecho");
  }, []);

  // Ctrl+Z / Cmd+Z deshace, salvo cuando se escribe en un campo.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const campo = (e.target as HTMLElement)?.closest?.("input, select, textarea");
      if (!campo && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        deshacer();
      }
      if (e.key === "Escape") setSel(null);
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [deshacer]);

  // Avisar antes de salir con cambios sin guardar.
  useEffect(() => {
    if (!cambios) return;
    const antes = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", antes);
    return () => window.removeEventListener("beforeunload", antes);
  }, [cambios]);

  /* Geometría ----------------------------------------------------------------- */
  const minutoEn = (dia: number, y: number) => {
    const col = columnas.current[ORDEN_SEMANA.indexOf(dia)];
    if (!col) return rango.desde;
    const r = col.getBoundingClientRect();
    const m = rango.desde + ((y - r.top) / r.height) * largo;
    return Math.max(rango.desde, Math.min(rango.hasta, m));
  };
  const diaEn = (x: number, porDefecto: number) => {
    for (const [i, col] of columnas.current.entries()) {
      const r = col?.getBoundingClientRect();
      if (r && x >= r.left && x < r.right) return ORDEN_SEMANA[i];
    }
    return porDefecto;
  };
  const pct = (m: number) => ((m - rango.desde) / largo) * 100;

  /* Arrastre ------------------------------------------------------------------ */
  const calcular = (a: Arrastre, x: number, y: number): Previa | null => {
    const lista = vivo.current.franjas;
    if (a.tipo === "crear") {
      const f = franjaNueva(lista, a.dia, a.ancla, minutoEn(a.dia, y));
      return f ? { franja: { id: "nueva", dia: a.dia, ...f }, valida: true } : null;
    }
    const f = lista.find((o) => o.id === a.id);
    if (!f) return null;
    if (a.tipo === "mover") {
      const dia = diaEn(x, f.dia);
      const delta = redondear(minutoEn(f.dia, y) - a.ancla);
      const m = mover(lista, f.id, delta, dia);
      if (m) return { franja: m, valida: true };
      const inicio = Math.max(0, f.inicio + delta);
      return { franja: { ...f, dia, inicio, fin: inicio + f.fin - f.inicio }, valida: false };
    }
    const e = estirar(lista, f.id, a.tipo, redondear(minutoEn(f.dia, y)));
    return e ? { franja: e, valida: true } : null;
  };

  const soltar = (a: Arrastre, p: Previa | null, x: number, y: number, t: number) => {
    const lista = vivo.current.franjas;
    // Un toque o clic sin arrastre lo resuelven los onClick (crear o seleccionar), no el pointerup:
    // si el panel se abriera aquí, el clic que sigue caería sobre él.
    if (!a.movido) return;
    finArrastre.current = t;
    const final = p ?? calcular(a, x, y);
    if (!final) return;
    if (!final.valida) {
      setAviso({ tipo: "error", texto: "No cabe ahí: se cruzaría con otra franja de ese día." });
      return;
    }
    const f = final.franja;
    if (a.tipo === "crear") {
      const nueva = { ...f, id: nuevoId(), lugar: pincel?.id ?? null };
      aplicar([...lista, nueva], `Franja creada: ${DIAS[f.dia]} de ${aHora(f.inicio)} a ${aHora(f.fin)}`);
      setSel(nueva.id);
    } else {
      aplicar(reemplazar(lista, f), `${DIAS[f.dia]} de ${aHora(f.inicio)} a ${aHora(f.fin)}`);
      setSel(f.id);
    }
  };

  const empezar = (e: React.PointerEvent, tipo: Tipo, dia: number, f?: Franja) => {
    if (e.button !== 0 || guardando) return;
    const tactil = e.pointerType !== "mouse";
    // En pantallas táctiles una franja solo se arrastra si ya está seleccionada; si no, el dedo hace scroll.
    if (tactil && tipo !== "crear" && f && f.id !== sel) {
      arrastre.current = { tipo: "mover", id: f.id, dia, ancla: 0, x0: e.clientX, y0: e.clientY, movido: false, tactil };
    } else {
      const ancla = tipo === "crear" ? minutoEn(dia, e.clientY) : tipo === "mover" ? minutoEn(dia, e.clientY) : 0;
      arrastre.current = { tipo, id: f?.id, dia, ancla, x0: e.clientX, y0: e.clientY, movido: false, tactil };
    }
    e.stopPropagation();
    const soloTocar = tactil && (tipo === "crear" || (f && f.id !== sel));

    const alMover = (ev: PointerEvent) => {
      const a = arrastre.current;
      if (!a) return;
      if (!a.movido && Math.hypot(ev.clientX - a.x0, ev.clientY - a.y0) < (a.tactil ? 8 : 4)) return;
      if (soloTocar) {
        // Fue un gesto de scroll, no un toque.
        terminar();
        return;
      }
      a.movido = true;
      setPrevia(calcular(a, ev.clientX, ev.clientY));
    };
    const alSoltar = (ev: PointerEvent) => {
      const a = arrastre.current;
      terminar();
      if (a) soltar(a, vivo.current.previa, ev.clientX, ev.clientY, ev.timeStamp);
    };
    const terminar = () => {
      window.removeEventListener("pointermove", alMover);
      window.removeEventListener("pointerup", alSoltar);
      window.removeEventListener("pointercancel", terminar);
      arrastre.current = null;
      setPrevia(null);
    };
    window.addEventListener("pointermove", alMover);
    window.addEventListener("pointerup", alSoltar);
    window.addEventListener("pointercancel", terminar);
  };

  const crearConClic = (dia: number, y: number, t: number) => {
    if (guardando || t - finArrastre.current < 120) return;
    const m = minutoEn(dia, y);
    const f = franjaNueva(franjas, dia, m, m);
    if (!f) return;
    const nueva = { id: nuevoId(), dia, ...f, lugar: pincel?.id ?? null };
    aplicar([...franjas, nueva], `Franja creada: ${DIAS[dia]} de ${aHora(f.inicio)} a ${aHora(f.fin)}${varios && pincel ? ` en ${pincel.nombre}` : ""}`);
    setSel(nueva.id);
  };

  /* Teclado sobre una franja ------------------------------------------------ */
  const teclaFranja = (e: React.KeyboardEvent, f: Franja) => {
    let r: Franja | null = null;
    const i = ORDEN_SEMANA.indexOf(f.dia);
    if (e.key === "ArrowUp" && e.shiftKey) r = estirar(franjas, f.id, "fin", f.fin - PASO);
    else if (e.key === "ArrowDown" && e.shiftKey) r = estirar(franjas, f.id, "fin", f.fin + PASO);
    else if (e.key === "ArrowUp") r = mover(franjas, f.id, -PASO);
    else if (e.key === "ArrowDown") r = mover(franjas, f.id, PASO);
    else if (e.key === "ArrowLeft" && i > 0) r = mover(franjas, f.id, 0, ORDEN_SEMANA[i - 1]);
    else if (e.key === "ArrowRight" && i < 6) r = mover(franjas, f.id, 0, ORDEN_SEMANA[i + 1]);
    else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      quitar(f.id);
      return;
    } else return;
    e.preventDefault();
    if (r && (r.inicio !== f.inicio || r.fin !== f.fin || r.dia !== f.dia)) {
      aplicar(reemplazar(franjas, r), `${DIAS[r.dia]} de ${aHora(r.inicio)} a ${aHora(r.fin)}`);
      setSel(r.id);
      // El botón cambia de columna al moverse de día: devolverle el foco.
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-franja="${r.id}"]`)?.focus());
    } else if (!r) {
      setAnuncio("No cabe ahí");
    }
  };

  const quitar = (id: string) => {
    const f = franjas.find((x) => x.id === id);
    if (!f) return;
    aplicar(franjas.filter((x) => x.id !== id), `Franja quitada: ${DIAS[f.dia]} de ${aHora(f.inicio)} a ${aHora(f.fin)}`);
    setSel(null);
  };

  const guardar = () =>
    iniciarGuardado(async () => {
      const r = await guardarSemana(franjas.map(({ dia, inicio, fin, lugar }) => ({ dia, inicio, fin, lugar: lugar ?? lugares[0]?.id ?? null })));
      if ("error" in r) {
        setAviso({ tipo: "error", texto: r.error });
      } else {
        setGuardadas(franjas);
        setHistorial([]);
        setSel(null);
        setAviso({ tipo: "ok", texto: r.ok });
      }
    });

  const descartar = () => {
    setFranjas(guardadas);
    setHistorial([]);
    setSel(null);
    setAviso(null);
  };

  /* Render -------------------------------------------------------------------- */
  const marcas = Array.from({ length: largo / 60 + 1 }, (_, i) => rango.desde + i * 60);
  const enPantalla = (dia: number) => {
    const lista = previa ? franjas.filter((f) => f.id !== previa.franja.id) : franjas;
    return delDia(lista, dia);
  };
  const totalMin = minutosSemana(franjas);
  const porLugar = minutosPorLugar(franjas.map((f) => ({ ...f, lugar: lugarDe(f)?.id ?? null })));

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <section className="min-w-0 rounded-xl border border-slate-200 bg-white" aria-labelledby="titulo-semana">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-slate-200 px-4 py-4 sm:px-5">
          <h2 id="titulo-semana" className="subtitulo">Semana tipo</h2>
          <p className="text-sm text-slate-600">
            <span className="cifra font-semibold text-tinta">{horas(totalMin)}</span> horas de atención por semana
          </p>
        </div>

        {varios && (
          <fieldset className="border-b border-slate-200 px-4 py-3 sm:px-5">
            <legend className="sr-only">Lugar de las franjas nuevas</legend>
            <p className="mb-2 text-sm font-semibold text-slate-700" aria-hidden="true">Las franjas nuevas van en</p>
            <div className="flex flex-wrap gap-2">
              {lugares.map((l) => {
                const c = colorLugar(l.color);
                return (
                  <label key={l.id} className="chip cursor-pointer gap-2 has-checked:border-tinta has-checked:bg-white has-checked:text-tinta has-checked:ring-2 has-checked:ring-tinta has-focus-visible:outline-3 has-focus-visible:outline-amarillo">
                    <input type="radio" name="pincel" className="sr-only" checked={pincel?.id === l.id} onChange={() => setPincel(l.id)} />
                    <span aria-hidden="true" className={`size-3 rounded-full ${c.punto}`} />
                    {l.nombre}
                    <span className="cifra text-sm font-normal text-slate-600">{horas(porLugar.get(l.id) ?? 0)} h</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}

        <div className="px-2 pt-2 pb-4 sm:px-5 sm:pt-3">
          <div
            className="grid grid-cols-[2.25rem_repeat(7,minmax(0,1fr))] [--hora:38px] sm:grid-cols-[3rem_repeat(7,minmax(0,1fr))] sm:[--hora:44px]"
            style={{ "--horas": largo / 60 } as React.CSSProperties}
          >
            {/* Encabezado de días */}
            <div />
            {ORDEN_SEMANA.map((d) => {
              const min = minutosSemana(delDia(franjas, d));
              return (
                <div key={d} className="px-0.5 pb-2 text-center">
                  <p className={`text-[13px] font-semibold sm:text-sm ${min ? "text-tinta" : "text-slate-500"}`}>
                    <span className="sm:hidden" aria-hidden="true">{CORTO[d].slice(0, 2)}</span>
                    <span className="max-sm:sr-only">{CORTO[d]}</span>
                    <span className="sr-only">{DIAS[d].slice(3)}</span>
                  </p>
                  <p className="cifra text-[11px] text-slate-500 sm:text-xs">{min ? `${horas(min)} h` : "Libre"}</p>
                </div>
              );
            })}

            {/* Regla de horas */}
            <div className="relative h-[calc(var(--hora)*var(--horas))]" aria-hidden="true">
              {marcas.map((m, i) => (
                <span
                  key={m}
                  className={`cifra absolute right-1.5 text-[11px] leading-none text-slate-500 sm:right-2 sm:text-xs ${i === 0 ? "" : "-translate-y-1/2"}`}
                  style={{ top: `${pct(m)}%` }}
                >
                  {String(m / 60).padStart(2, "0")}
                </span>
              ))}
            </div>

            {/* Columnas */}
            {ORDEN_SEMANA.map((d, i) => (
              <div
                key={d}
                ref={(el) => {
                  columnas.current[i] = el;
                }}
                onPointerDown={(e) => empezar(e, "crear", d)}
                onClick={(e) => crearConClic(d, e.clientY, e.timeStamp)}
                className="grilla-semana relative h-[calc(var(--hora)*var(--horas))] cursor-crosshair touch-pan-y border-l border-slate-200 select-none last:border-r"
                aria-label={`${DIAS[d]}: arrastra para crear una franja`}
                role="group"
              >
                {enPantalla(d).map((f) => (
                  <BloqueFranja
                    key={f.id}
                    f={f}
                    lugar={lugarDe(f)}
                    mostrarLugar={varios}
                    top={pct(f.inicio)}
                    alto={pct(f.fin) - pct(f.inicio)}
                    seleccionada={f.id === sel}
                    onPointerDown={(e, tipo) => empezar(e, tipo, d, f)}
                    onKeyDown={(e) => teclaFranja(e, f)}
                    onClick={() => setSel(f.id)}
                  />
                ))}
                {previa && previa.franja.dia === d && (
                  <BloqueFranja
                    f={previa.franja}
                    lugar={previa.franja.id === "nueva" ? pincel : lugarDe(previa.franja)}
                    top={pct(previa.franja.inicio)}
                    alto={pct(previa.franja.fin) - pct(previa.franja.inicio)}
                    fantasma={previa.franja.id === "nueva" ? "nueva" : previa.valida ? "moviendo" : "invalida"}
                  />
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Barra de guardado */}
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-b-xl border-t px-4 py-3 sm:px-5 ${cambios ? "sticky bottom-0 z-20 border-marca-200 bg-marca-50" : "border-slate-200 bg-slate-50"}`}
        >
          <p className="text-sm font-medium text-slate-700" role="status">
            {aviso ? (
              <span className={aviso.tipo === "error" ? "text-red-800" : "text-acento"}>{aviso.texto}</span>
            ) : cambios ? (
              <span className="text-tinta">Tienes cambios sin guardar.</span>
            ) : (
              "Las pacientes reservan dentro de estas franjas."
            )}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {historial.length > 0 && (
              <button type="button" onClick={deshacer} className="btn-peligro text-tinta hover:bg-white" disabled={guardando}>
                <IconoDeshacer />
                Deshacer
              </button>
            )}
            {cambios && (
              <>
                <button type="button" onClick={descartar} className="btn-sec" disabled={guardando}>
                  Descartar
                </button>
                <button type="button" onClick={guardar} className="btn" disabled={guardando}>
                  {guardando ? "Guardando…" : "Guardar horarios"}
                </button>
              </>
            )}
          </div>
        </div>
        <p className="sr-only" aria-live="polite">{anuncio}</p>
      </section>

      <aside
        className={
          seleccionada
            ? "min-w-0 rounded-xl border border-slate-200 bg-white max-xl:fixed max-xl:inset-x-0 max-xl:bottom-0 max-xl:z-40 max-xl:max-h-[80dvh] max-xl:overflow-y-auto max-xl:rounded-b-none max-xl:border-x-0 max-xl:border-b-0 max-xl:shadow-[0_-12px_32px_-12px_rgb(38_33_74/0.35)] xl:sticky xl:top-6"
            : "min-w-0 rounded-xl border border-slate-200 bg-white xl:sticky xl:top-6"
        }
        aria-label={seleccionada ? "Editar franja" : "Herramientas de horario"}
      >
        {seleccionada ? (
          <PanelFranja
            key={seleccionada.id}
            f={seleccionada}
            franjas={franjas}
            lugares={varios ? lugares : []}
            onCambiar={(f) => aplicar(reemplazar(franjas, f), `${DIAS[f.dia]} de ${aHora(f.inicio)} a ${aHora(f.fin)}`)}
            onRepetir={(dias) => {
              const r = repetir(franjas, seleccionada.id, dias, nuevoId);
              aplicar(r.franjas, "Franja repetida");
              return r.saltados;
            }}
            onQuitar={() => quitar(seleccionada.id)}
            onCerrar={() => setSel(null)}
          />
        ) : (
          <PanelGeneral
            franjas={franjas}
            lugares={varios ? lugares : []}
            pincel={pincel?.id}
            onAgregar={(f) => {
              const nueva = { id: nuevoId(), ...f };
              aplicar([...franjas, nueva], `Franja creada: ${DIAS[f.dia]} de ${aHora(f.inicio)} a ${aHora(f.fin)}`);
            }}
            onCopiar={(desde, a) => aplicar(copiarDia(franjas, desde, a, nuevoId), `${DIAS[desde]} copiado`)}
          />
        )}
      </aside>
    </div>
  );
}

/* Bloque de una franja en la grilla ----------------------------------------- */
function BloqueFranja({
  f,
  lugar,
  mostrarLugar,
  top,
  alto,
  seleccionada,
  fantasma,
  onPointerDown,
  onKeyDown,
  onClick,
}: {
  f: Franja;
  lugar?: LugarEditor;
  mostrarLugar?: boolean;
  top: number;
  alto: number;
  seleccionada?: boolean;
  fantasma?: "nueva" | "moviendo" | "invalida";
  onPointerDown?: (e: React.PointerEvent, tipo: Tipo) => void;
  onKeyDown?: (e: React.KeyboardEvent) => void;
  onClick?: () => void;
}) {
  const corta = f.fin - f.inicio < 45;
  const color = colorLugar(lugar?.color).franja;
  const estilo = fantasma
    ? fantasma === "invalida"
      ? "border-2 border-dashed border-rosa bg-rosa-claro/90 text-tinta"
      : fantasma === "nueva"
        ? "border-2 border-dashed border-marca-600 bg-marca-50/90 text-marca-800"
        : `${color} border-2 border-tinta! shadow-[0_10px_24px_-12px_rgb(38_33_74/0.55)]`
    : seleccionada
      ? `${color} border-2 border-tinta! shadow-[0_6px_16px_-10px_rgb(38_33_74/0.5)]`
      : `${color} border`;
  const texto = (
    <>
      <span className="cifra block text-[11px] leading-tight font-semibold sm:text-[13px]">
        {aHora(f.inicio)}
        <span className="max-sm:hidden"> a {aHora(f.fin)}</span>
      </span>
      {!corta && <span className="cifra block text-[11px] leading-tight sm:hidden">{aHora(f.fin)}</span>}
      {mostrarLugar && lugar && f.fin - f.inicio >= 60 && (
        <span className="mt-0.5 block w-full truncate text-[11px] leading-tight font-medium opacity-90 max-sm:hidden sm:text-xs">{lugar.nombre}</span>
      )}
    </>
  );
  const posicion = { top: `${top}%`, height: `${alto}%` };

  if (fantasma)
    return (
      <div className={`pointer-events-none absolute inset-x-0.5 z-20 overflow-hidden rounded-md px-1 py-0.5 sm:inset-x-1 sm:px-2 sm:py-1 ${estilo}`} style={posicion} aria-hidden="true">
        {texto}
      </div>
    );

  return (
    <div
      className={`group absolute inset-x-0.5 z-10 sm:inset-x-1 ${seleccionada ? "touch-none" : "touch-pan-y"}`}
      style={posicion}
      onPointerDown={(e) => onPointerDown?.(e, "mover")}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        data-franja={f.id}
        onClick={onClick}
        onKeyDown={onKeyDown}
        aria-pressed={seleccionada}
        aria-label={`${DIAS[f.dia]} de ${aHora(f.inicio)} a ${aHora(f.fin)}${mostrarLugar && lugar ? `, en ${lugar.nombre}` : ""}. Flechas para mover, Mayúscula y flechas para cambiar el término, Suprimir para quitar.`}
        className={`flex h-full w-full cursor-grab flex-col items-start justify-start overflow-hidden rounded-md px-1 py-0.5 text-left transition-[border-color,box-shadow] duration-150 active:cursor-grabbing sm:px-2 sm:py-1 ${estilo}`}
      >
        {texto}
      </button>
      {/* Bordes para estirar: siempre activos con mouse; en el celular, al seleccionar la franja. */}
      {(["inicio", "fin"] as const).map((borde) => (
        <div
          key={borde}
          aria-hidden="true"
          onPointerDown={(e) => onPointerDown?.(e, borde)}
          className={`absolute inset-x-0 flex cursor-ns-resize justify-center ${borde === "inicio" ? "-top-1.5" : "-bottom-1.5"} ${seleccionada ? "h-4 [@media(pointer:coarse)]:h-6" : "h-3 [@media(pointer:coarse)]:pointer-events-none"} ${borde === "inicio" && seleccionada ? "[@media(pointer:coarse)]:-top-3" : ""} ${borde === "fin" && seleccionada ? "[@media(pointer:coarse)]:-bottom-3" : ""}`}
        >
          <span
            className={`mt-1.5 h-1 w-6 rounded-full bg-marca-700 transition-opacity duration-150 ${seleccionada ? "opacity-100" : "opacity-0 group-hover:opacity-60"} ${seleccionada ? "[@media(pointer:coarse)]:mt-2.5" : ""}`}
          />
        </div>
      ))}
    </div>
  );
}

/* Panel lateral con una franja seleccionada ---------------------------------- */
function PanelFranja({
  f,
  franjas,
  lugares,
  onCambiar,
  onRepetir,
  onQuitar,
  onCerrar,
}: {
  f: Franja;
  franjas: Franja[];
  lugares: LugarEditor[];
  onCambiar: (f: Franja) => void;
  onRepetir: (dias: number[]) => number[];
  onQuitar: () => void;
  onCerrar: () => void;
}) {
  const [inicio, setInicio] = useState(aHora(f.inicio));
  const [fin, setFin] = useState(aHora(f.fin));
  const [dias, setDias] = useState<number[]>([]);
  const [nota, setNota] = useState("");
  // Si la franja cambia desde la grilla (arrastre o teclado), los campos la siguen.
  const [visto, setVisto] = useState(f);
  if (visto.inicio !== f.inicio || visto.fin !== f.fin || visto.dia !== f.dia) {
    setVisto(f);
    setInicio(aHora(f.inicio));
    setFin(aHora(f.fin));
  }

  const problema = revisar(franjas, f, inicio, fin);
  const probar = (i: string, t: string) => {
    if (revisar(franjas, f, i, t)) return;
    const nueva = { ...f, inicio: aMinutos(i)!, fin: aMinutos(t)! };
    if (nueva.inicio !== f.inicio || nueva.fin !== f.fin) {
      setVisto(nueva);
      onCambiar(nueva);
    }
  };

  return (
    <div>
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <div>
          <h2 className="subtitulo">{DIAS[f.dia]}</h2>
          <p className="cifra text-sm text-slate-600">
            {aHora(f.inicio)} a {aHora(f.fin)}, {horas(f.fin - f.inicio)} h
          </p>
        </div>
        <button type="button" onClick={onCerrar} className="btn-sec min-h-10 px-3.5 text-sm">
          Listo
        </button>
      </div>

      <div className="space-y-6 p-5">
        <div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="etiqueta" htmlFor="franja-inicio">Desde</label>
              <input
                className="campo cifra"
                id="franja-inicio"
                type="time"
                step={300}
                value={inicio}
                aria-invalid={problema?.campo === "inicio" || undefined}
                aria-describedby={problema ? "franja-problema" : undefined}
                onChange={(e) => {
                  setInicio(e.target.value);
                  probar(e.target.value, fin);
                }}
              />
            </div>
            <div>
              <label className="etiqueta" htmlFor="franja-fin">Hasta</label>
              <input
                className="campo cifra"
                id="franja-fin"
                type="time"
                step={300}
                value={fin}
                aria-invalid={problema?.campo === "fin" || undefined}
                aria-describedby={problema ? "franja-problema" : undefined}
                onChange={(e) => {
                  setFin(e.target.value);
                  probar(inicio, e.target.value);
                }}
              />
            </div>
          </div>
          {problema && (
            <p id="franja-problema" className="mt-2 text-sm font-medium text-red-800">
              {problema.texto}
            </p>
          )}
        </div>

        {lugares.length > 1 && (
          <div>
            <label className="etiqueta" htmlFor="franja-lugar">Lugar</label>
            <select
              id="franja-lugar"
              className="campo"
              value={lugares.some((l) => l.id === f.lugar) ? (f.lugar as string) : lugares[0].id}
              onChange={(e) => onCambiar({ ...f, lugar: e.target.value })}
            >
              {lugares.map((l) => (
                <option key={l.id} value={l.id}>{l.nombre}</option>
              ))}
            </select>
          </div>
        )}

        <fieldset>
          <legend className="etiqueta">Repetir esta franja en</legend>
          <ChipsDias
            nombre="repetir"
            elegidos={dias}
            deshabilitado={f.dia}
            onCambiar={(d) => {
              setDias(d);
              setNota("");
            }}
          />
          <button
            type="button"
            className="btn-sec mt-3 w-full disabled:cursor-not-allowed disabled:border-slate-300 disabled:text-slate-500 disabled:hover:bg-white"
            disabled={!dias.length}
            onClick={() => {
              const saltados = onRepetir(dias);
              setDias([]);
              setNota(
                saltados.length
                  ? `No se copió en ${lista(saltados.map((d) => DIAS[d].toLowerCase()))}: ahí se cruza con otra franja.`
                  : "Listo, quedó repetida.",
              );
            }}
          >
            {dias.length ? `Repetir en ${dias.length} ${dias.length === 1 ? "día" : "días"}` : "Elige los días"}
          </button>
          {nota && <p className="mt-2 text-sm text-slate-700" role="status">{nota}</p>}
        </fieldset>

        <button type="button" onClick={onQuitar} className="btn-peligro -ml-3">
          <IconoBasurero />
          Quitar franja
        </button>
      </div>
    </div>
  );
}

function revisar(franjas: Franja[], f: Franja, i: string, t: string): { campo: "inicio" | "fin"; texto: string } | null {
  const a = aMinutos(i);
  const b = aMinutos(t);
  if (a == null) return { campo: "inicio", texto: "Escribe la hora de inicio completa, por ejemplo 09:00." };
  if (b == null) return { campo: "fin", texto: "Escribe la hora de término completa, por ejemplo 13:00." };
  if (b <= a) return { campo: "fin", texto: `La hora de término debe ser después de las ${aHora(a)}.` };
  if (b - a < 5) return { campo: "fin", texto: "La franja debe durar al menos 5 minutos." };
  const choque = delDia(franjas, f.dia, f.id).find((o) => o.inicio < b && a < o.fin);
  if (choque) return { campo: a < choque.inicio ? "fin" : "inicio", texto: `Se cruza con la franja de ${aHora(choque.inicio)} a ${aHora(choque.fin)}.` };
  if (!cabe(franjas, { ...f, inicio: a, fin: b })) return { campo: "fin", texto: "Esa franja no cabe en el día." };
  return null;
}

/* Panel lateral sin selección -------------------------------------------- */
function PanelGeneral({
  franjas,
  lugares,
  pincel,
  onAgregar,
  onCopiar,
}: {
  franjas: Franja[];
  lugares: LugarEditor[];
  pincel?: string;
  onAgregar: (f: Omit<Franja, "id">) => void;
  onCopiar: (desde: number, a: number[]) => void;
}) {
  const [dia, setDia] = useState(1);
  const [inicio, setInicio] = useState("09:00");
  const [fin, setFin] = useState("13:00");
  const [error, setError] = useState("");
  const [lugar, setLugar] = useState<string | undefined>(undefined);
  const lugarElegido = lugares.some((l) => l.id === lugar) ? lugar : pincel;
  const conHorario = ORDEN_SEMANA.filter((d) => franjas.some((f) => f.dia === d));
  const [desde, setDesde] = useState<number>(conHorario[0] ?? 1);
  const [destino, setDestino] = useState<number[]>([]);
  const [nota, setNota] = useState("");

  const agregar = (e: React.FormEvent) => {
    e.preventDefault();
    const r = revisar(franjas, { id: "", dia, inicio: 0, fin: 0 }, inicio, fin);
    if (r) {
      setError(r.texto);
      return;
    }
    setError("");
    onAgregar({ dia, inicio: aMinutos(inicio)!, fin: aMinutos(fin)!, lugar: lugarElegido ?? null });
  };

  return (
    <div>
      <div className="border-b border-slate-200 px-5 py-4">
        <h2 className="subtitulo">Cómo editar</h2>
        <ul className="mt-2 space-y-1.5 text-sm text-slate-700">
          <li><b className="font-semibold text-tinta">Arrastra</b> sobre un día para crear una franja, o tócalo en el celular.</li>
          <li><b className="font-semibold text-tinta">Mueve</b> una franja arrastrándola, también a otro día.</li>
          <li><b className="font-semibold text-tinta">Estira</b> sus bordes para cambiar la hora.</li>
          <li><b className="font-semibold text-tinta">Tócala</b> para escribir la hora exacta, repetirla o quitarla.</li>
        </ul>
      </div>

      <form onSubmit={agregar} className="space-y-3 border-b border-slate-200 p-5" noValidate>
        <h3 className="font-semibold text-tinta">Agregar con la hora exacta</h3>
        <div>
          <label className="etiqueta" htmlFor="nueva-dia">Día</label>
          <select id="nueva-dia" className="campo" value={dia} onChange={(e) => setDia(Number(e.target.value))}>
            {ORDEN_SEMANA.map((d) => (
              <option key={d} value={d}>{DIAS[d]}</option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="etiqueta" htmlFor="nueva-inicio">Desde</label>
            <input id="nueva-inicio" className="campo cifra" type="time" step={300} value={inicio} onChange={(e) => setInicio(e.target.value)} />
          </div>
          <div>
            <label className="etiqueta" htmlFor="nueva-fin">Hasta</label>
            <input id="nueva-fin" className="campo cifra" type="time" step={300} value={fin} onChange={(e) => setFin(e.target.value)} />
          </div>
        </div>
        {lugares.length > 1 && (
          <div>
            <label className="etiqueta" htmlFor="nueva-lugar">Lugar</label>
            <select id="nueva-lugar" className="campo" value={lugarElegido} onChange={(e) => setLugar(e.target.value)}>
              {lugares.map((l) => (
                <option key={l.id} value={l.id}>{l.nombre}</option>
              ))}
            </select>
          </div>
        )}
        {error && <p className="text-sm font-medium text-red-800" role="alert">{error}</p>}
        <button className="btn w-full">Agregar franja</button>
      </form>

      <fieldset className="space-y-3 p-5">
        <legend className="sr-only">Copiar un día completo</legend>
        <h3 className="font-semibold text-tinta" aria-hidden="true">Copiar un día completo</h3>
        <div>
          <label className="etiqueta" htmlFor="copiar-desde">Copiar el horario del</label>
          <select id="copiar-desde" className="campo" value={desde} onChange={(e) => setDesde(Number(e.target.value))}>
            {ORDEN_SEMANA.map((d) => (
              <option key={d} value={d}>{DIAS[d].toLowerCase()}</option>
            ))}
          </select>
        </div>
        <div>
          <p className="etiqueta" id="copiar-a">a estos días</p>
          <ChipsDias nombre="copiar" elegidos={destino} deshabilitado={desde} onCambiar={setDestino} etiquetadoPor="copiar-a" />
          <p className="mt-2 text-[13px] text-slate-600">Lo que esos días tengan se reemplaza.</p>
        </div>
        <button
          type="button"
          className="btn-sec w-full disabled:cursor-not-allowed disabled:border-slate-300 disabled:text-slate-500 disabled:hover:bg-white"
          disabled={!destino.length}
          onClick={() => {
            onCopiar(desde, destino);
            setNota(`Copiado a ${lista(destino.map((d) => DIAS[d].toLowerCase()))}. Recuerda guardar.`);
            setDestino([]);
          }}
        >
          Copiar
        </button>
        {nota && <p className="text-sm text-slate-700" role="status">{nota}</p>}
      </fieldset>
    </div>
  );
}

function ChipsDias({
  nombre,
  elegidos,
  deshabilitado,
  onCambiar,
  etiquetadoPor,
}: {
  nombre: string;
  elegidos: number[];
  deshabilitado?: number;
  onCambiar: (d: number[]) => void;
  etiquetadoPor?: string;
}) {
  const habilitados = ORDEN_SEMANA.filter((d) => d !== deshabilitado);
  return (
    <div role="group" aria-labelledby={etiquetadoPor}>
      <div className="grid grid-cols-7 gap-1">
        {ORDEN_SEMANA.map((d) => {
          const off = d === deshabilitado;
          return (
            <label
              key={d}
              className={`flex min-h-11 items-center justify-center rounded-lg border text-sm font-semibold transition-colors ${off ? "cursor-not-allowed border-dashed border-slate-300 text-slate-400" : "cursor-pointer border-slate-300 hover:border-marca-600 has-checked:border-marca-700 has-checked:bg-marca-700 has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-amarillo"}`}
            >
              <input
                type="checkbox"
                name={nombre}
                className="sr-only"
                disabled={off}
                checked={elegidos.includes(d)}
                onChange={(e) => onCambiar(e.target.checked ? [...elegidos, d] : elegidos.filter((x) => x !== d))}
              />
              <span aria-hidden="true">{CORTO[d].slice(0, 2)}</span>
              <span className="sr-only">{DIAS[d]}</span>
            </label>
          );
        })}
      </div>
      <div className="mt-1.5 flex gap-4 text-[13px] font-semibold text-marca-700">
        <button type="button" className="cursor-pointer rounded underline-offset-2 hover:underline" onClick={() => onCambiar(habilitados.filter((d) => d >= 1 && d <= 5))}>
          Lunes a viernes
        </button>
        {elegidos.length > 0 && (
          <button type="button" className="cursor-pointer rounded underline-offset-2 hover:underline" onClick={() => onCambiar([])}>
            Ninguno
          </button>
        )}
      </div>
    </div>
  );
}

const lista = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}`);

function IconoDeshacer() {
  return (
    <svg viewBox="0 0 20 20" className="size-4" aria-hidden="true">
      <path d="M7.5 5 4 8.5 7.5 12M4.5 8.5h7a4.5 4.5 0 0 1 0 9H9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function IconoBasurero() {
  return (
    <svg viewBox="0 0 20 20" className="size-4" aria-hidden="true">
      <path d="M4 6h12M8 6V4.5h4V6M6 6l.7 10h6.6L14 6M8.5 9v4.5M11.5 9v4.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
