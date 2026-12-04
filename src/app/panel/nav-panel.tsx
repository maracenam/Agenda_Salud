"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Calendario, Ficha, Reloj } from "@/components/marca";

function IconoPerfil({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </svg>
  );
}

function IconoLista({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" aria-hidden="true">
      <path d="M9 6.5h11M9 12h11M9 17.5h11" />
      <circle cx="4.75" cy="6.5" r="1" fill="currentColor" />
      <circle cx="4.75" cy="12" r="1" fill="currentColor" />
      <circle cx="4.75" cy="17.5" r="1" fill="currentColor" />
    </svg>
  );
}

function IconoBarras({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" aria-hidden="true">
      <path d="M5 20V11M12 20V5M19 20v-6" />
    </svg>
  );
}

function IconoDerivar({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 12h12M12 6l6 6-6 6" />
      <path d="M20 5v14" />
    </svg>
  );
}

function IconoIngresos({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <circle cx="12" cy="12" r="2.5" />
      <path d="M6.5 9.5v.01M17.5 14.5v.01" />
    </svg>
  );
}

function IconoPlantilla({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="3.5" width="16" height="17" rx="2" />
      <path d="M8 8h8M8 12h5M8 16h6" />
    </svg>
  );
}

const ENLACES = [
  { href: "/panel", t: "Agenda", I: Calendario },
  { href: "/panel/pacientes", t: "Pacientes", I: Ficha },
  { href: "/panel/plantillas", t: "Plantillas de ficha", I: IconoPlantilla },
  { href: "/panel/horarios", t: "Horarios", I: Reloj },
  { href: "/panel/servicios", t: "Prestaciones", I: IconoLista },
  { href: "/panel/derivaciones", t: "Derivaciones", I: IconoDerivar },
  { href: "/panel/ingresos", t: "Mis ingresos", I: IconoIngresos },
  { href: "/panel/indicadores", t: "Indicadores", I: IconoBarras },
  { href: "/panel/perfil", t: "Mi perfil", I: IconoPerfil },
];

export function NavPanel() {
  const ruta = usePathname();
  return (
    <nav aria-label="Panel profesional" className="min-w-0">
      <ul className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:overflow-visible lg:px-3 lg:pb-0">
        {ENLACES.map(({ href, t, I }) => {
          const activo = href === "/panel" ? ruta === "/panel" : ruta.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={activo ? "page" : undefined}
                className={`flex min-h-11 items-center gap-3 rounded-full px-3.5 text-[15px] font-semibold whitespace-nowrap transition-colors ${
                  activo ? "bg-white text-noche" : "text-marca-100 hover:bg-white/10 hover:text-white"
                }`}
              >
                <I className="size-5 shrink-0" />
                {t}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
