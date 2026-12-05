import { formatoFechaCorta } from "@/lib/fechas";
import type { Campo, Datos } from "@/lib/especialidades";

/** Valor de un campo retirado, sin saber su tipo: fechas y decimales a la chilena. */
export function valorSuelto(v: Datos[string]) {
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) return formatoFechaCorta(v + "T12:00:00");
  return String(v).replace(/^(-?\d+)\.(\d+)$/, "$1,$2");
}

export function valorLegible(c: Campo, v: Datos[string]) {
  if (c.tipo === "fecha" && typeof v === "string") return formatoFechaCorta(v + "T12:00:00");
  if (c.tipo === "numero") return `${String(v).replace(".", ",")}${c.unidad ? ` ${c.unidad}` : ""}`;
  return String(v);
}
