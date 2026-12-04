import Link from "next/link";
import { Ubicacion } from "@/components/marca";
import { direccionLugar, textoDias, type Lugar } from "@/lib/lugares";

type Props = {
  lugares: (Lugar & { dias?: number[] })[];
  elegido?: string;
  /** Enlace para elegir cada lugar (la página se vuelve a cargar con ?lugar=). */
  href: (lugarId: string) => string;
  titulo?: string;
};

/**
 * CU-16: la paciente (o la profesional en su panel) elige dónde atenderse. Cada opción
 * muestra el nombre, la dirección y los días. Son enlaces: la elección queda en la URL.
 */
export function ElegirLugar({ lugares, elegido, href, titulo = "Dónde" }: Props) {
  if (lugares.length < 2) return null;
  return (
    <nav aria-label={titulo}>
      <p className="mb-3 text-lg font-bold">{titulo}</p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {lugares.map((l) => {
          const activo = l.id === elegido;
          const dir = direccionLugar(l);
          return (
            <li key={l.id}>
              <Link
                href={href(l.id)}
                scroll={false}
                aria-current={activo ? "true" : undefined}
                className={`flex h-full items-start gap-3 rounded-xl border-2 px-4 py-3 transition-colors ${
                  activo ? "border-marca-700 bg-marca-50" : "border-slate-200 bg-white hover:border-marca-600"
                }`}
              >
                <Ubicacion className={`mt-0.5 size-5 shrink-0 ${activo ? "text-marca-700" : "text-slate-500"}`} />
                <span className="min-w-0">
                  <span className="block font-semibold text-tinta">{l.nombre}</span>
                  {dir && <span className="block text-[15px] text-slate-600">{dir}</span>}
                  {l.dias && l.dias.length > 0 && <span className="mayus block text-sm font-medium text-marca-800">{textoDias(l.dias)}</span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
