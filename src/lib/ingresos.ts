/**
 * CU-13 y CU-14: registro de pagos y "Mis ingresos".
 * Todo aquí es puro (sin red ni base de datos) para poder probarlo.
 */

export type Prevision = "fonasa" | "isapre" | "particular";
export type MedioPago = "efectivo" | "transferencia" | "tarjeta" | "bono_fonasa" | "bono_isapre";

export const PREVISIONES: { valor: Prevision; t: string }[] = [
  { valor: "fonasa", t: "Fonasa" },
  { valor: "isapre", t: "Isapre" },
  { valor: "particular", t: "Particular" },
];

export const MEDIOS: { valor: MedioPago; t: string; bono?: boolean }[] = [
  { valor: "transferencia", t: "Transferencia" },
  { valor: "efectivo", t: "Efectivo" },
  { valor: "tarjeta", t: "Tarjeta" },
  { valor: "bono_fonasa", t: "Bono Fonasa", bono: true },
  { valor: "bono_isapre", t: "Bono Isapre", bono: true },
];

export const esPrevision = (v: unknown): v is Prevision => PREVISIONES.some((p) => p.valor === v);
export const esMedio = (v: unknown): v is MedioPago => MEDIOS.some((m) => m.valor === v);
export const nombreMedio = (m: string) => MEDIOS.find((x) => x.valor === m)?.t ?? m;
export const nombrePrevision = (p: string | null | undefined, isapre?: string | null) =>
  p === "isapre" && isapre ? `Isapre ${isapre}` : (PREVISIONES.find((x) => x.valor === p)?.t ?? "Sin informar");

/**
 * Medio de pago que se propone al marcar "atendida", para que baste un toque.
 * Se propone bono solo si la paciente tiene esa previsión y la profesional recibe ese bono.
 * Si no, se repite el último medio que no fue bono (la costumbre de la consulta).
 */
export function medioSugerido(o: {
  prevision: Prevision | null | undefined;
  recibeBonoFonasa: boolean;
  recibeBonoIsapre: boolean;
  ultimoMedio?: MedioPago | null;
}): MedioPago {
  if (o.prevision === "fonasa" && o.recibeBonoFonasa) return "bono_fonasa";
  if (o.prevision === "isapre" && o.recibeBonoIsapre) return "bono_isapre";
  if (o.ultimoMedio && !MEDIOS.find((m) => m.valor === o.ultimoMedio)?.bono) return o.ultimoMedio;
  return "transferencia";
}

/** Lee un monto escrito a mano: "25.000", "$25000", "25 000". Devuelve null si no es válido. */
export function leerMonto(v: unknown): number | null {
  const s = String(v ?? "").replace(/[$\s.]/g, "").replace(/,00?$/, "");
  if (!/^\d{1,8}$/.test(s)) return null;
  const n = Number(s);
  return n <= 10_000_000 ? n : null;
}

/**
 * Tasa de retención de la boleta de honorarios (Ley 21.133), en %.
 * Sube 0,75 puntos por año hasta llegar a 17% en 2028.
 */
export function tasaRetencion(anio: number): number {
  const tabla: Record<number, number> = { 2021: 11.5, 2022: 12.25, 2023: 13, 2024: 13.75, 2025: 14.5, 2026: 15.25, 2027: 16 };
  if (anio >= 2028) return 17;
  return tabla[anio] ?? 10.75;
}

/** Si se emite boleta por "bruto": cuánto va al SII como retención y cuánto queda. */
export function estimarRetencion(bruto: number, anio: number) {
  const tasa = tasaRetencion(anio);
  const retencion = Math.round((bruto * tasa) / 100);
  return { tasa, retencion, liquido: bruto - retencion };
}

/** "2026-11" válido, o null. */
export function mesValido(v: unknown): string | null {
  const s = String(v ?? "");
  const m = /^(\d{4})-(\d{2})$/.exec(s);
  if (!m) return null;
  const mes = Number(m[2]);
  return mes >= 1 && mes <= 12 && Number(m[1]) >= 2020 && Number(m[1]) <= 2100 ? s : null;
}

/** Primer día del mes y primer día del mes siguiente (YYYY-MM-DD), para filtrar [desde, hasta). */
export function rangoMes(mes: string) {
  const [a, m] = mes.split("-").map(Number);
  const f = (anio: number, mm: number) => `${anio}-${String(mm).padStart(2, "0")}-01`;
  return { desde: f(a, m), hasta: m === 12 ? f(a + 1, 1) : f(a, m + 1), anio: a };
}

export function mesVecino(mes: string, paso: number) {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + paso, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

// Régimen tributario (CU-17) ------------------------------------------------------
export type Regimen = "honorarios" | "exento" | "afecto";
export type TratamientoIva = "exento" | "afecto";

export const REGIMENES: { valor: Regimen; t: string; corto: string; detalle: string }[] = [
  {
    valor: "honorarios",
    t: "Boleta de honorarios",
    corto: "Honorarios",
    detalle: "Persona natural. No lleva IVA; se retiene un porcentaje que se abona a tu renta de abril.",
  },
  {
    valor: "exento",
    t: "Empresa exenta de IVA",
    corto: "Exento",
    detalle: "Sociedad o empresa con prestaciones de salud ambulatorias exentas. Boleta o factura exenta.",
  },
  {
    valor: "afecto",
    t: "Empresa afecta a IVA",
    corto: "Con IVA",
    detalle: "Cobras IVA (19%). Tus precios se entienden con IVA incluido.",
  },
];

export const esRegimen = (v: unknown): v is Regimen => REGIMENES.some((r) => r.valor === v);
export const esTratamientoIva = (v: unknown): v is TratamientoIva => v === "exento" || v === "afecto";
export const nombreRegimen = (r: string | null | undefined) => REGIMENES.find((x) => x.valor === r)?.t ?? "Boleta de honorarios";

/** Tasa del IVA en %, art. 14 del DL 825. */
export const TASA_IVA = 19;

/**
 * Si un cobro lleva IVA. Con honorarios nunca; con empresa manda la prestación y, si no dice nada,
 * el perfil. Es la misma regla que aplica la base de datos al guardar el cobro.
 */
export function llevaIva(regimen: Regimen, prestacion?: TratamientoIva | null): boolean {
  if (regimen === "honorarios") return false;
  return (prestacion ?? regimen) === "afecto";
}

/** IVA contenido en un monto con IVA incluido: neto = bruto / 1,19 redondeado al peso. */
export function separarIva(bruto: number) {
  const neto = Math.round((bruto * 100) / (100 + TASA_IVA));
  return { neto, iva: bruto - neto };
}

export type Desglose = { bruto: number; iva: number; retencion: number; liquido: number };

/** Bruto, impuesto y lo que queda para un cobro (o un total) en un régimen. */
export function desglosar(bruto: number, regimen: Regimen, afectoIva: boolean, anio: number): Desglose {
  if (regimen === "honorarios") {
    const { retencion, liquido } = estimarRetencion(bruto, anio);
    return { bruto, iva: 0, retencion, liquido };
  }
  if (afectoIva) {
    const { neto, iva } = separarIva(bruto);
    return { bruto, iva, retencion: 0, liquido: neto };
  }
  return { bruto, iva: 0, retencion: 0, liquido: bruto };
}

export type Cobro = { id: string; medio: MedioPago; monto: number; boleta_emitida: boolean; regimen?: Regimen; afecto_iva?: boolean };

/**
 * Resumen del mes. Cada cobro se calcula con el régimen que tenía al cobrarse. La retención se
 * calcula sobre la suma de honorarios y el IVA sobre la suma afecta, para redondear una sola vez.
 */
export function resumenIngresos(cobros: Cobro[], anio: number) {
  const total = cobros.reduce((s, c) => s + c.monto, 0);
  const porMedio = MEDIOS.map((m) => {
    const de = cobros.filter((c) => c.medio === m.valor);
    return { medio: m.valor, t: m.t, cantidad: de.length, monto: de.reduce((s, c) => s + c.monto, 0) };
  }).filter((m) => m.cantidad > 0);
  const sinBoleta = cobros.filter((c) => !c.boleta_emitida && c.monto > 0);
  const montoSinBoleta = sinBoleta.reduce((s, c) => s + c.monto, 0);

  const tipo = (c: Cobro) => (c.regimen ?? "honorarios") === "honorarios" ? "honorarios" : c.afecto_iva ? "afecto" : "exento";
  const suma = (t: string) => cobros.filter((c) => tipo(c) === t).reduce((s, c) => s + c.monto, 0);
  const honorarios = suma("honorarios");
  const afecto = suma("afecto");
  const exento = suma("exento");
  const ret = estimarRetencion(honorarios, anio);
  const { iva } = separarIva(afecto);
  const porTipo = [
    { tipo: "honorarios" as const, t: "Con boleta de honorarios", monto: honorarios },
    { tipo: "exento" as const, t: "Exento de IVA", monto: exento },
    { tipo: "afecto" as const, t: "Con IVA incluido", monto: afecto },
  ].filter((x) => x.monto > 0);

  return {
    total,
    cantidad: cobros.length,
    porMedio,
    sinBoleta: sinBoleta.length,
    montoSinBoleta,
    porTipo,
    tasa: ret.tasa,
    retencion: ret.retencion,
    iva,
    impuestos: ret.retencion + iva,
    liquido: total - ret.retencion - iva,
  };
}

// Exportar a Excel ----------------------------------------------------------------
export type FilaExport = {
  fecha: string;
  hora: string;
  paciente: string;
  rut: string | null;
  prestacion: string | null;
  prevision: string;
  medio: string;
  folio_bono: string | null;
  monto: number;
  boleta: boolean;
  boleta_numero: string | null;
  regimen?: string;
  iva?: number;
  retencion?: number;
  liquido?: number;
  /** CU-16: lugar de atención de la cita. */
  lugar?: string | null;
};

/** Celda CSV segura: comillas escapadas y sin fórmulas (evita inyección de fórmulas en Excel). */
export function celda(v: string | number | null | undefined): string {
  if (v == null) return "";
  if (typeof v === "number") return String(v);
  let s = v.replace(/[\r\n]+/g, " ");
  if (/^[=+\-@\t]/.test(s)) s = `'${s}`;
  return /[";]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * CSV con punto y coma y BOM UTF-8: Excel en español (Chile) lo abre con columnas y tildes bien.
 */
export function csvIngresos(filas: FilaExport[]): string {
  const cabecera = ["Fecha", "Hora", "Paciente", "RUT", "Prestación", "Previsión", "Medio de pago", "Folio bono", "Monto", "Boleta emitida", "N° boleta", "Régimen", "IVA", "Retención estimada", "Líquido", "Lugar"];
  const lineas = filas.map((f) =>
    [f.fecha, f.hora, f.paciente, f.rut, f.prestacion, f.prevision, f.medio, f.folio_bono, f.monto, f.boleta ? "Sí" : "No", f.boleta_numero, f.regimen ?? null, f.iva ?? null, f.retencion ?? null, f.liquido ?? null, f.lugar ?? null].map(celda).join(";"),
  );
  return "﻿" + [cabecera.map(celda).join(";"), ...lineas].join("\r\n") + "\r\n";
}

/** Portal de boletas de honorarios electrónicas del SII. */
export const URL_SII_BOLETAS = "https://www.sii.cl/servicios_online/1040-.html";
