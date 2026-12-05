"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ComponentProps } from "react";
import { cambiosDelBorrador, leerBorrador, serializarBorrador, type Campos } from "@/lib/borrador";

type Fallo = { error: string; campo?: string };

type Props = Omit<ComponentProps<"form">, "action" | "onSubmit"> & {
  /** Server Action. Si devuelve { error, campo? } el formulario lo muestra sin borrar nada. */
  action: (formData: FormData) => Promise<unknown>;
  /** Vaciar los campos cuando la acción termina bien (formularios para agregar algo nuevo). */
  limpiarAlGuardar?: boolean;
  /** Se llama cuando la acción termina bien sin redirigir (por ejemplo, para cerrar un diálogo). */
  alGuardar?: (resultado: unknown) => void;
  /**
   * Clave de sessionStorage (ver lib/borrador). Si se da, lo escrito se guarda mientras se escribe
   * y se recupera si la persona sale de la página sin guardar y vuelve.
   */
  borrador?: string;
};

/** Campos que se guardan en el borrador: los que la persona escribe o marca. */
function camposDe(form: HTMLFormElement): Campos {
  const c: Campos = {};
  for (const el of Array.from(form.elements)) {
    if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) || !el.name) continue;
    if (el instanceof HTMLInputElement) {
      if (["hidden", "password", "file", "submit", "button", "reset"].includes(el.type)) continue;
      if (el.type === "checkbox") c[el.name] = el.checked;
      else if (el.type === "radio") {
        if (el.checked) c[el.name] = el.value;
        else if (!(el.name in c)) c[el.name] = "";
      } else c[el.name] = el.value;
    } else c[el.name] = el.value;
  }
  return c;
}

function aplicar(form: HTMLFormElement, campos: Campos) {
  for (const el of Array.from(form.elements)) {
    if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) || !(el.name in campos)) continue;
    const v = campos[el.name];
    if (el instanceof HTMLInputElement && el.type === "checkbox") el.checked = v === true;
    else if (el instanceof HTMLInputElement && el.type === "radio") el.checked = el.value === v;
    else if (typeof v === "string" && !(el instanceof HTMLInputElement && ["hidden", "password", "file"].includes(el.type))) el.value = v;
  }
}

const almacen = () => {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
};

const esFallo = (r: unknown): r is Fallo => !!r && typeof r === "object" && typeof (r as Fallo).error === "string";

/**
 * Formulario que envía a una Server Action sin borrar lo escrito si algo falla.
 *
 * Con `<form action={...}>` React vacía los campos al terminar la acción, y una redirección
 * con ?error= vuelve a montar la página. Aquí el envío se hace a mano: si la acción devuelve
 * un error, se muestra en el formulario y, si indica el campo, junto a ese campo.
 */
export function Formulario({ action, limpiarAlGuardar, alGuardar, borrador, children, ...props }: Props) {
  const ref = useRef<HTMLFormElement>(null);
  const aviso = useRef<HTMLParagraphElement>(null);
  const enviado = useRef(false);
  const [fallo, setFallo] = useState<Fallo | null>(null);
  const [enviando, iniciar] = useTransition();
  const ok = useSearchParams().get("ok");
  const [recuperado, setRecuperado] = useState(false);

  // Borrador: recuperar al montar y guardar con cada cambio. Se escucha en el DOM (no con
  // onInput de React) para no recoger lo que se escribe en diálogos de otros formularios.
  useEffect(() => {
    const form = ref.current;
    const ss = almacen();
    if (!borrador || !form || !ss) return;
    const guardado = leerBorrador(ss.getItem(borrador));
    if (guardado) {
      if (cambiosDelBorrador(guardado, camposDe(form)).length > 0) {
        aplicar(form, guardado);
        setRecuperado(true);
      } else ss.removeItem(borrador);
    } else ss.removeItem(borrador);
    const guardar = () => {
      try {
        ss.setItem(borrador, serializarBorrador(camposDe(form)));
      } catch {
        // Sin espacio o almacenamiento bloqueado: el formulario sigue funcionando igual.
      }
    };
    form.addEventListener("input", guardar);
    form.addEventListener("change", guardar);
    return () => {
      form.removeEventListener("input", guardar);
      form.removeEventListener("change", guardar);
    };
  }, [borrador]);

  const descartar = () => {
    if (borrador) almacen()?.removeItem(borrador);
    ref.current?.reset();
    setRecuperado(false);
  };

  // Terminó bien y volvió a esta misma página con ?ok=: se vacía si es para agregar algo nuevo.
  useEffect(() => {
    if (ok && enviado.current) {
      enviado.current = false;
      if (limpiarAlGuardar) ref.current?.reset();
    }
  }, [ok, limpiarAlGuardar]);

  const mostrar = (f: Fallo) => {
    setFallo(f);
    const el = f.campo ? ref.current?.elements.namedItem(f.campo) : null;
    if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) {
      el.setCustomValidity(f.error);
      el.setAttribute("aria-invalid", "true");
      el.focus();
      el.reportValidity();
      const limpiar = () => {
        el.setCustomValidity("");
        el.removeAttribute("aria-invalid");
        el.removeEventListener("input", limpiar);
        el.removeEventListener("change", limpiar);
      };
      el.addEventListener("input", limpiar);
      el.addEventListener("change", limpiar);
    } else {
      requestAnimationFrame(() => aviso.current?.scrollIntoView({ block: "center", behavior: "smooth" }));
    }
  };

  return (
    <form
      {...props}
      ref={ref}
      aria-busy={enviando || undefined}
      onSubmit={(e) => {
        e.preventDefault();
        // Un formulario dentro de un diálogo (portal) no debe enviar también el de afuera.
        e.stopPropagation();
        if (enviando) return;
        const form = e.currentTarget;
        const fd = new FormData(form, (e.nativeEvent as SubmitEvent).submitter);
        enviado.current = true;
        setFallo(null);
        // Si la acción falla, el borrador vuelve a guardarse: lo escrito sigue en pantalla.
        const respaldo = borrador ? serializarBorrador(camposDe(form)) : null;
        const ss = borrador ? almacen() : null;
        if (borrador) ss?.removeItem(borrador);
        const restaurar = () => {
          if (borrador && respaldo) {
            try {
              ss?.setItem(borrador, respaldo);
            } catch {}
          }
        };
        iniciar(async () => {
          let r: unknown;
          try {
            r = await action(fd);
          } catch (err) {
            // redirect() de Next también llega como excepción: significa que se guardó bien.
            if (!(err && typeof err === "object" && "digest" in err && String((err as { digest: unknown }).digest).startsWith("NEXT_REDIRECT"))) restaurar();
            throw err;
          }
          if (esFallo(r)) {
            enviado.current = false;
            restaurar();
            mostrar(r);
          } else {
            setRecuperado(false);
            alGuardar?.(r);
          }
        });
      }}
    >
      {recuperado && (
        <p role="status" className="col-span-full flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-marca-200 bg-marca-50 px-4 py-3 text-[15px] text-tinta">
          <span className="flex-1 basis-60">Recuperamos lo que llevabas escrito sin guardar. Revísalo y guarda cuando quieras.</span>
          <button type="button" onClick={descartar} className="enlace min-h-9 cursor-pointer text-sm font-semibold">
            Descartar cambios
          </button>
        </p>
      )}
      {fallo && (
        <p ref={aviso} role="alert" className="col-span-full flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[15px] font-medium text-red-900">
          <svg viewBox="0 0 20 20" aria-hidden="true" className="mt-0.5 size-5 shrink-0"><circle cx="10" cy="10" r="10" fill="#b42318" /><path d="M10 5.5v5.5M10 14.2v.3" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" /></svg>
          {fallo.error}
        </p>
      )}
      {children}
    </form>
  );
}
