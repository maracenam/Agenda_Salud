// CU-17 régimen tributario: bruto, IVA o retención y líquido en Mis ingresos y el cierre
import { describe, expect, it } from "vitest";
import { csvIngresos, desglosar, esRegimen, esTratamientoIva, llevaIva, nombreRegimen, resumenIngresos, separarIva, TASA_IVA } from "@/lib/ingresos";

describe("CU-17 validación", () => {
  it("régimen solo de la lista blanca", () => {
    expect(esRegimen("honorarios")).toBe(true);
    expect(esRegimen("exento")).toBe(true);
    expect(esRegimen("afecto")).toBe(true);
    expect(esRegimen("HONORARIOS")).toBe(false);
    expect(esRegimen("'; drop table pagos")).toBe(false);
    expect(esRegimen(null)).toBe(false);
  });
  it("IVA por prestación solo exento o afecto", () => {
    expect(esTratamientoIva("afecto")).toBe(true);
    expect(esTratamientoIva("")).toBe(false);
    expect(esTratamientoIva("honorarios")).toBe(false);
  });
  it("nombre del régimen, honorarios si no hay", () => {
    expect(nombreRegimen("exento")).toBe("Empresa exenta de IVA");
    expect(nombreRegimen(null)).toBe("Boleta de honorarios");
  });
});

describe("CU-17 llevaIva", () => {
  it("con honorarios nunca hay IVA, aunque la prestación diga afecta", () => {
    expect(llevaIva("honorarios")).toBe(false);
    expect(llevaIva("honorarios", "afecto")).toBe(false);
  });
  it("con empresa manda la prestación", () => {
    expect(llevaIva("exento", "afecto")).toBe(true);
    expect(llevaIva("afecto", "exento")).toBe(false);
  });
  it("si la prestación no dice nada, manda el perfil", () => {
    expect(llevaIva("exento", null)).toBe(false);
    expect(llevaIva("afecto", null)).toBe(true);
  });
});

describe("CU-17 IVA incluido", () => {
  it("la tasa es 19%", () => expect(TASA_IVA).toBe(19));
  it("separa neto e IVA de un precio con IVA, sumando exacto", () => {
    expect(separarIva(119000)).toEqual({ neto: 100000, iva: 19000 });
    expect(separarIva(25000)).toEqual({ neto: 21008, iva: 3992 });
    expect(separarIva(0)).toEqual({ neto: 0, iva: 0 });
    for (const b of [1, 99, 12345, 9999999]) {
      const { neto, iva } = separarIva(b);
      expect(neto + iva).toBe(b);
    }
  });
});

describe("CU-17 desglosar", () => {
  it("honorarios: retención 15,25% en 2026", () =>
    expect(desglosar(100000, "honorarios", false, 2026)).toEqual({ bruto: 100000, iva: 0, retencion: 15250, liquido: 84750 }));
  it("honorarios: 16% en 2027", () => expect(desglosar(100000, "honorarios", false, 2027).retencion).toBe(16000));
  it("exento: todo queda", () => expect(desglosar(30000, "exento", false, 2026)).toEqual({ bruto: 30000, iva: 0, retencion: 0, liquido: 30000 }));
  it("afecto: el IVA sale del precio", () =>
    expect(desglosar(119000, "afecto", true, 2026)).toEqual({ bruto: 119000, iva: 19000, retencion: 0, liquido: 100000 }));
  it("empresa afecta con prestación exenta: sin IVA", () => expect(desglosar(20000, "afecto", false, 2026).iva).toBe(0));
});

describe("CU-17 resumenIngresos por régimen", () => {
  const base = { medio: "transferencia" as const, boleta_emitida: false };
  it("cobros antiguos sin régimen se calculan como honorarios (igual que antes)", () => {
    const r = resumenIngresos([{ id: "1", ...base, monto: 100000 }], 2026);
    expect(r).toMatchObject({ total: 100000, retencion: 15250, iva: 0, impuestos: 15250, liquido: 84750 });
  });
  it("exento: sin impuestos", () => {
    const r = resumenIngresos([{ id: "1", ...base, monto: 40000, regimen: "exento", afecto_iva: false }], 2026);
    expect(r).toMatchObject({ total: 40000, retencion: 0, iva: 0, impuestos: 0, liquido: 40000 });
    expect(r.porTipo).toEqual([{ tipo: "exento", t: "Exento de IVA", monto: 40000 }]);
  });
  it("mes mixto: cada cobro con su régimen", () => {
    const r = resumenIngresos(
      [
        { id: "1", ...base, monto: 100000, regimen: "honorarios" },
        { id: "2", ...base, monto: 50000, regimen: "exento", afecto_iva: false },
        { id: "3", ...base, monto: 119000, regimen: "exento", afecto_iva: true },
      ],
      2026,
    );
    expect(r.total).toBe(269000);
    expect(r.retencion).toBe(15250);
    expect(r.iva).toBe(19000);
    expect(r.impuestos).toBe(34250);
    expect(r.liquido).toBe(234750);
    expect(r.porTipo.map((t) => [t.tipo, t.monto])).toEqual([["honorarios", 100000], ["exento", 50000], ["afecto", 119000]]);
  });
  it("bruto = impuestos + líquido siempre", () => {
    const r = resumenIngresos(
      [
        { id: "1", ...base, monto: 33333, regimen: "honorarios" },
        { id: "2", ...base, monto: 12347, regimen: "afecto", afecto_iva: true },
        { id: "3", ...base, monto: 777, regimen: "afecto", afecto_iva: true },
      ],
      2026,
    );
    expect(r.impuestos + r.liquido).toBe(r.total);
  });
});

describe("CU-17 exportar con desglose", () => {
  it("agrega régimen, IVA, retención y líquido al final", () => {
    const csv = csvIngresos([
      { fecha: "2026-12-03", hora: "10:00", paciente: "Ana", rut: null, prestacion: "Ecografía", prevision: "Particular", medio: "Tarjeta", folio_bono: null, monto: 119000, boleta: true, boleta_numero: "9", regimen: "Empresa, con IVA", iva: 19000, retencion: 0, liquido: 100000 },
    ]);
    const [cab, fila] = csv.replace("﻿", "").trim().split("\r\n");
    expect(cab.endsWith("Régimen;IVA;Retención estimada;Líquido;Lugar")).toBe(true);
    expect(fila.endsWith("119000;Sí;9;Empresa, con IVA;19000;0;100000;")).toBe(true);
  });
});
