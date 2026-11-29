// CU-12: prestación escrita en el momento y hora libre al agendar desde el panel
import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { agendarCita, validarPrestacionPersonalizada } from "@/lib/agendar";
import { horaDeMinutos, instanteChile } from "@/lib/fechas";
import { impedimento, minutosDe, revisarHoraLibre } from "@/lib/hora-libre";

describe("CU-12 validar prestación personalizada", () => {
  it("acepta nombre, duración y precio con puntos o signo peso", () => {
    expect(validarPrestacionPersonalizada({ nombre: "  Retiro de   implante ", duracion: "40", precio: "$25.000", guardar: "on" })).toEqual({
      ok: true,
      datos: { nombre: "Retiro de implante", duracion: 40, precio: 25000, guardar: true },
    });
  });
  it("el precio es opcional y por defecto no se guarda en mis prestaciones", () => {
    expect(validarPrestacionPersonalizada({ nombre: "Visita domiciliaria", duracion: 90 })).toEqual({
      ok: true,
      datos: { nombre: "Visita domiciliaria", duracion: 90, precio: null, guardar: false },
    });
  });
  it.each([
    [{ nombre: "x", duracion: "30" }, "nombre"],
    [{ nombre: "x".repeat(121), duracion: "30" }, "nombre"],
    [{ nombre: "Retiro", duracion: "5" }, "duración"],
    [{ nombre: "Retiro", duracion: "241" }, "duración"],
    [{ nombre: "Retiro", duracion: "30.5" }, "duración"],
    [{ nombre: "Retiro", duracion: "media hora" }, "duración"],
    [{ nombre: "Retiro", duracion: "30", precio: "-5" }, "precio"],
    [{ nombre: "Retiro", duracion: "30", precio: "20 lucas" }, "precio"],
    [{ nombre: "Retiro", duracion: "30", precio: "10.000.001" }, "precio"],
  ])("rechaza %o", (entrada, palabra) => {
    const r = validarPrestacionPersonalizada(entrada);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain(palabra);
  });
});

describe("CU-12 hora libre: avisos", () => {
  const base = { duracion: 45, horarios: [{ ini: 9 * 60, fin: 13 * 60 }], citas: [{ ini: 10 * 60 + 30, fin: 11 * 60 + 15 }], bloqueos: [{ ini: 13 * 60, fin: 14 * 60 }], ahora: null };
  const hora = horaDeMinutos;

  it("dentro del horario y sin choques: se puede", () => {
    const r = revisarHoraLibre({ ...base, inicio: 9 * 60 + 15 });
    expect(r).toMatchObject({ fin: 10 * 60, fueraHorario: false, bloqueo: false, choque: null });
    expect(impedimento(r, hora)).toBeNull();
  });
  it("fuera del horario avisa pero deja agendar", () => {
    const r = revisarHoraLibre({ ...base, inicio: 18 * 60 });
    expect(r.fueraHorario).toBe(true);
    expect(impedimento(r, hora)).toBeNull();
  });
  it("si se pasa del término del horario también cuenta como fuera de horario", () => {
    expect(revisarHoraLibre({ ...base, inicio: 12 * 60 + 30 }).fueraHorario).toBe(true);
  });
  it("un día sin horario siempre queda fuera de horario", () => {
    expect(revisarHoraLibre({ ...base, horarios: [], inicio: 10 * 60 }).fueraHorario).toBe(true);
  });
  it("sobre un bloqueo avisa pero deja agendar", () => {
    const r = revisarHoraLibre({ ...base, inicio: 13 * 60 + 30 });
    expect(r.bloqueo).toBe(true);
    expect(impedimento(r, hora)).toBeNull();
  });
  it("si choca con otra cita no deja agendar y dice con cuál", () => {
    const r = revisarHoraLibre({ ...base, inicio: 10 * 60 });
    expect(r.choque).toEqual({ ini: 630, fin: 675 });
    expect(impedimento(r, hora)).toBe("Choca con otra cita de 10:30 a 11:15. Elige otra hora.");
  });
  it("terminar justo cuando empieza otra cita no es choque", () => {
    expect(revisarHoraLibre({ ...base, inicio: 9 * 60 + 45 }).choque).toBeNull();
    expect(revisarHoraLibre({ ...base, inicio: 11 * 60 + 15 }).choque).toBeNull();
  });
  it("hoy no deja una hora que ya pasó", () => {
    const r = revisarHoraLibre({ ...base, inicio: 9 * 60, ahora: 9 * 60 + 5 });
    expect(impedimento(r, hora)).toContain("ya pasó");
  });
  it("no deja que la cita termine al día siguiente", () => {
    const r = revisarHoraLibre({ ...base, inicio: 23 * 60 + 30 });
    expect(impedimento(r, hora)).toContain("medianoche");
  });
  it("lee horas HH:MM", () => {
    expect(minutosDe("07:05")).toBe(425);
    expect(minutosDe("24:00")).toBeNull();
    expect(minutosDe("7:5")).toBeNull();
    expect(horaDeMinutos(1440)).toBe("24:00");
  });
});

describe("CU-12 hora libre: instante en hora de Chile", () => {
  it("convierte respetando el horario de verano (-03) e invierno (-04)", () => {
    expect(instanteChile("2026-12-07", "18:30")).toBe("2026-12-07T21:30:00.000Z");
    expect(instanteChile("2026-07-06", "18:30")).toBe("2026-07-06T22:30:00.000Z");
  });
  it("rechaza fechas u horas mal escritas", () => {
    expect(instanteChile("2026-12-07", "25:00")).toBeNull();
    expect(instanteChile("mañana", "10:00")).toBeNull();
  });
});

describe("CU-12 agendarCita con prestación escrita y hora libre", () => {
  it("manda los datos de la prestación y la hora libre a la base de datos", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { id: "cita-9" }, error: null });
    const supabase = { rpc } as unknown as SupabaseClient;
    const r = await agendarCita({
      supabase,
      admin: null,
      profesionalId: "pro",
      paciente: { tipo: "existente", id: "6f1c2b8e-1111-4a4a-8888-123456789abc" },
      servicio: { nombre: "Retiro de implante", duracion: 40, precio: 25000, guardar: false },
      inicio: "2026-12-07T21:30:00.000Z",
      horaLibre: true,
    });
    expect(r.ok).toBe(true);
    expect(rpc).toHaveBeenCalledWith("agendar_desde_panel", {
      p_paciente: "6f1c2b8e-1111-4a4a-8888-123456789abc",
      p_inicio: "2026-12-07T21:30:00.000Z",
      p_servicio: null,
      p_nombre: "Retiro de implante",
      p_duracion: 40,
      p_precio: 25000,
      p_guardar: false,
      p_hora_libre: true,
      p_motivo: null,
    });
  });
});
