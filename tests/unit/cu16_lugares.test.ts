/**
 * CU-16 Agendas por lugar de atención: lógica pura de lugares y semana tipo con lugar por franja.
 */
import { describe, expect, it } from "vitest";
import {
  COLORES_LUGAR,
  colorLugar,
  diasDeLugar,
  direccionLugar,
  elegirLugar,
  esUuid,
  ingresosPorLugar,
  lugaresConHorario,
  primerDiaConAtencion,
  textoDias,
  validarLugar,
} from "@/lib/lugares";
import { copiarDia, desdeFilas, firma, minutosPorLugar, repetir, validarSemana, type Franja } from "@/lib/semana";
import { diaSemana, sumarDias } from "@/lib/fechas";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
let n = 0;
const id = () => `n${++n}`;

describe("RF-16.1 Registrar lugares de atención", () => {
  it("valida y limpia nombre, dirección, comuna e indicaciones", () => {
    const r = validarLugar({ nombre: "  Centro   Médico Norte ", direccion: " Av. Norte 100 ", comuna: "Recoleta", indicaciones: "" });
    expect(r).toEqual({ ok: true, datos: { nombre: "Centro Médico Norte", direccion: "Av. Norte 100", comuna: "Recoleta", indicaciones: null } });
  });
  it("el nombre es obligatorio y tiene largo máximo", () => {
    expect(validarLugar({ nombre: "   " })).toMatchObject({ ok: false, campo: "nombre" });
    expect(validarLugar({ nombre: "x".repeat(61) })).toMatchObject({ ok: false, campo: "nombre" });
    expect(validarLugar({ nombre: 42 })).toMatchObject({ ok: false, campo: "nombre" });
  });
  it("no repite el nombre de otro lugar activo, sin importar mayúsculas", () => {
    const otros = [{ id: A, nombre: "Consulta Ñuñoa" }];
    expect(validarLugar({ nombre: "consulta ñuñoa" }, otros)).toMatchObject({ ok: false, error: "Ya tienes un lugar con ese nombre." });
    // Al editar el mismo lugar no choca consigo mismo
    expect(validarLugar({ nombre: "Consulta Ñuñoa" }, otros, A)).toMatchObject({ ok: true });
  });
  it("limita dirección, comuna e indicaciones", () => {
    expect(validarLugar({ nombre: "A", direccion: "x".repeat(201) })).toMatchObject({ ok: false, campo: "direccion" });
    expect(validarLugar({ nombre: "A", comuna: "x".repeat(81) })).toMatchObject({ ok: false, campo: "comuna" });
    expect(validarLugar({ nombre: "A", indicaciones: "x".repeat(301) })).toMatchObject({ ok: false, campo: "indicaciones" });
  });
  it("arma la dirección para mostrar", () => {
    expect(direccionLugar({ direccion: "Irarrázaval 2000", comuna: "Ñuñoa" })).toBe("Irarrázaval 2000, Ñuñoa");
    expect(direccionLugar({ direccion: null, comuna: " Ñuñoa " })).toBe("Ñuñoa");
    expect(direccionLugar(null)).toBe("");
  });
  it("cada color de lugar tiene sus clases y nunca usa el amarillo de la hora elegida", () => {
    expect(colorLugar(7)).toBe(COLORES_LUGAR[1]);
    expect(colorLugar(-2)).toBe(COLORES_LUGAR[2]);
    expect(colorLugar(undefined)).toBe(COLORES_LUGAR[0]);
    for (const c of COLORES_LUGAR) expect(`${c.franja} ${c.punto}`).not.toMatch(/amarillo/);
  });
  it("reconoce ids válidos", () => {
    expect(esUuid(A)).toBe(true);
    expect(esUuid("x' or 1=1")).toBe(false);
    expect(esUuid(undefined)).toBe(false);
  });
});

describe("RF-16.2 Semana tipo con franjas por lugar", () => {
  const base: Franja[] = [
    { id: "1", dia: 1, inicio: 9 * 60, fin: 13 * 60, lugar: A },
    { id: "2", dia: 1, inicio: 15 * 60, fin: 18 * 60, lugar: B },
  ];
  it("lee el lugar de cada franja guardada", () => {
    const f = desdeFilas([{ id: "x", dia_semana: 3, hora_inicio: "10:00:00", hora_fin: "14:00:00", lugar_id: B }]);
    expect(f[0]).toMatchObject({ dia: 3, inicio: 600, fin: 840, lugar: B });
  });
  it("guarda el lugar de cada franja y rechaza lugares ajenos o mal formados", () => {
    const v = validarSemana(base.map(({ dia, inicio, fin, lugar }) => ({ dia, inicio, fin, lugar })), [A, B]);
    expect(v).toEqual({
      filas: [
        { dia_semana: 1, hora_inicio: "09:00", hora_fin: "13:00", lugar_id: A },
        { dia_semana: 1, hora_inicio: "15:00", hora_fin: "18:00", lugar_id: B },
      ],
    });
    expect(validarSemana([{ dia: 1, inicio: 540, fin: 600, lugar: "'; drop table" }])).toEqual({ error: "Una franja tiene un lugar no válido." });
    expect(validarSemana([{ dia: 1, inicio: 540, fin: 600, lugar: B }], [A])).toMatchObject({ error: expect.stringContaining("ya no existe") });
  });
  it("una franja sin lugar sigue siendo válida (va al lugar principal)", () => {
    expect(validarSemana([{ dia: 2, inicio: 540, fin: 600 }])).toEqual({ filas: [{ dia_semana: 2, hora_inicio: "09:00", hora_fin: "10:00" }] });
  });
  it("las franjas de lugares distintos tampoco se cruzan el mismo día", () => {
    expect(validarSemana([
      { dia: 1, inicio: 540, fin: 780, lugar: A },
      { dia: 1, inicio: 720, fin: 900, lugar: B },
    ])).toMatchObject({ error: expect.stringContaining("se cruzan") });
  });
  it("copiar un día y repetir una franja conservan su lugar", () => {
    const copiado = copiarDia(base, 1, [3], id).filter((f) => f.dia === 3);
    expect(copiado.map((f) => f.lugar)).toEqual([A, B]);
    const r = repetir(base, "2", [5], id);
    expect(r.franjas.find((f) => f.dia === 5)?.lugar).toBe(B);
  });
  it("cambiar el lugar de una franja cuenta como cambio sin guardar", () => {
    expect(firma(base)).not.toBe(firma([{ ...base[0], lugar: B }, base[1]]));
  });
  it("suma las horas de cada lugar", () => {
    const m = minutosPorLugar(base);
    expect(m.get(A)).toBe(240);
    expect(m.get(B)).toBe(180);
  });
});

describe("RF-16.3 Elegir el lugar al reservar", () => {
  const lugares = [
    { id: A, nombre: "Norte", direccion: null, comuna: null, color: 0, activo: true },
    { id: B, nombre: "Ñuñoa", direccion: null, comuna: null, color: 1, activo: true },
    { id: "33333333-3333-4333-8333-333333333333", nombre: "Archivado", direccion: null, comuna: null, color: 2, activo: false },
  ];
  const horarios = [
    { dia_semana: 1, lugar_id: A },
    { dia_semana: 3, lugar_id: B },
    { dia_semana: 5, lugar_id: B },
  ];
  it("solo ofrece lugares activos con horario", () => {
    expect(lugaresConHorario(lugares, horarios).map((l) => l.nombre)).toEqual(["Norte", "Ñuñoa"]);
    expect(lugaresConHorario(lugares, [{ dia_semana: 1, lugar_id: A }]).map((l) => l.nombre)).toEqual(["Norte"]);
  });
  it("los días de cada lugar", () => {
    expect(diasDeLugar(horarios, B)).toEqual([3, 5]);
    expect(diasDeLugar(horarios, null).sort()).toEqual([1, 3, 5]);
  });
  it("respeta el lugar pedido, luego el preferido y si no el primero", () => {
    expect(elegirLugar(lugares, B)?.id).toBe(B);
    expect(elegirLugar(lugares, "otro", B)?.id).toBe(B);
    expect(elegirLugar(lugares, undefined)?.id).toBe(A);
    expect(elegirLugar([], A)).toBeUndefined();
  });
  it("parte en el primer día en que atiende en ese lugar", () => {
    // 2026-12-07 es lunes
    expect(primerDiaConAtencion("2026-12-07", [3], diaSemana, sumarDias)).toBe("2026-12-09");
    expect(primerDiaConAtencion("2026-12-07", [], diaSemana, sumarDias)).toBe("2026-12-07");
  });
  it("describe los días en palabras", () => {
    expect(textoDias([1, 2, 3, 4, 5])).toBe("lun a vie");
    expect(textoDias([3, 1])).toBe("lun y mié");
    expect(textoDias([1, 3, 5])).toBe("lun, mié y vie");
    expect(textoDias([0, 1, 2, 3, 4, 5, 6])).toBe("todos los días");
    expect(textoDias([])).toBe("");
  });
});

describe("RF-16.4 Ingresos por lugar", () => {
  it("agrupa lo cobrado por lugar, de mayor a menor", () => {
    const r = ingresosPorLugar([
      { monto: 20000, cita: { lugar: { id: A, nombre: "Norte" } } },
      { monto: 30000, cita: { lugar: { id: B, nombre: "Ñuñoa" } } },
      { monto: 15000, cita: { lugar: { id: A, nombre: "Norte" } } },
      { monto: 5000, cita: { lugar: null } },
    ]);
    expect(r).toEqual([
      { id: A, nombre: "Norte", monto: 35000, cantidad: 2 },
      { id: B, nombre: "Ñuñoa", monto: 30000, cantidad: 1 },
      { id: null, nombre: "Sin lugar", monto: 5000, cantidad: 1 },
    ]);
  });
});
