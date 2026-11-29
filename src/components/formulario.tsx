"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ComponentProps } from "react";

type Fallo = { error: string; campo?: string };

type Props = Omit<ComponentProps<"form">, "action" | "onSubmit"> & {
  /** Server Action. Si devuelve { error, campo? } el formulario lo muestra sin borrar nada. */
  action: (formData: FormData) => Promise<unknown>;
  /** Vaciar los campos cuando la acción termina bien (formularios para agregar algo nuevo). */
  limpiarAlGuardar?: boolean;
};

const esFallo = (r: unknown): r is Fallo => !!r && typeof r === "object" && typeof (r as Fallo).error === "string";

/**
 * Formulario que envía a una Server Action sin borrar lo escrito si algo falla.
 *
 * Con `<form action={...}>` React vacía los campos al terminar la acción, y una redirección
 * con ?error= vuelve a montar la página. Aquí el envío se hace a mano: si la acción devuelve
 * un error, se muestra en el formulario y, si indica el campo, junto a ese campo.
 */
export function Formulario({ action, limpiarAlGuardar, children, ...props }: Props) {
  const ref = useRef<HTMLFormElement>(null);
  const aviso = useRef<HTMLParagraphElement>(null);
  const enviado = useRef(false);
  const [fallo, setFallo] = useState<Fallo | null>(null);
  const [enviando, iniciar] = useTransition();
  const ok = useSearchParams().get("ok");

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
        if (enviando) return;
        const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        enviado.current = true;
        setFallo(null);
        iniciar(async () => {
          const r = await action(fd);
          if (esFallo(r)) {
            enviado.current = false;
            mostrar(r);
          }
        });
      }}
    >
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
