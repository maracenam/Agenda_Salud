/**
 * CU-12: revisión de una hora escrita a mano en "Otra hora". Se usa en el navegador para
 * avisar al tiro; la base de datos vuelve a revisar los choques al agendar.
 * Todo va en minutos desde la medianoche del día elegido, en hora de Chile.
 */

export type Rango = { ini: number; fin: number };

export type RevisionHora = {
  /** Minuto en que terminaría la cita. */
  fin: number;
  /** La hora ya pasó (solo si el día es hoy). */
  pasada: boolean;
  /** Terminaría después de la medianoche. */
  cruzaDia: boolean;
  /** Se cruza con otra cita: no se puede agendar. */
  choque: Rango | null;
  /** Queda (en todo o en parte) fuera del horario de atención de ese día. */
  fueraHorario: boolean;
  /** Se cruza con un bloqueo de la agenda (se puede agendar igual). */
  bloqueo: boolean;
};

export const DURACIONES = [10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 75, 90, 105, 120, 150, 180, 210, 240];

/** "HH:MM" a minutos, o null si no es una hora válida. */
export function minutosDe(hhmm: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

const cruza = (a: Rango, b: Rango) => a.ini < b.fin && b.ini < a.fin;

export function revisarHoraLibre(args: {
  inicio: number;
  duracion: number;
  horarios: Rango[];
  citas: Rango[];
  bloqueos: Rango[];
  /** Minuto actual si el día elegido es hoy; null si es otro día. */
  ahora: number | null;
}): RevisionHora {
  const { inicio, duracion, horarios, citas, bloqueos, ahora } = args;
  const r: Rango = { ini: inicio, fin: inicio + duracion };
  return {
    fin: r.fin,
    pasada: ahora != null && inicio <= ahora,
    cruzaDia: r.fin > 24 * 60,
    choque: citas.find((c) => cruza(c, r)) ?? null,
    fueraHorario: !horarios.some((h) => h.ini <= r.ini && r.fin <= h.fin),
    bloqueo: bloqueos.some((b) => cruza(b, r)),
  };
}

/** Lo que impide agendar, o null si se puede. */
export function impedimento(rev: RevisionHora, hora: (min: number) => string): string | null {
  if (rev.pasada) return "Esa hora ya pasó. Elige una más tarde.";
  if (rev.cruzaDia) return "La cita terminaría después de medianoche. Elige una hora más temprano.";
  if (rev.choque) return `Choca con otra cita de ${hora(rev.choque.ini)} a ${hora(rev.choque.fin)}. Elige otra hora.`;
  return null;
}
