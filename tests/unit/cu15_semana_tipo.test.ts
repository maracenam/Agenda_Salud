// CU-15 editar la semana tipo arrastrando sobre la grilla
import { describe, expect, it } from "vitest";
import {
  FIN_DEL_DIA,
  aHora,
  aMinutos,
  cabe,
  copiarDia,
  desdeFilas,
  estirar,
  firma,
  franjaNueva,
  hueco,
  minutosSemana,
  mover,
  rangoVisible,
  repetir,
  validarSemana,
  type Franja,
} from "@/lib/semana";

const h = (s: string) => aMinutos(s)!;
const f = (id: string, dia: number, inicio: string, fin: string): Franja => ({ id, dia, inicio: h(inicio), fin: h(fin) });
let n = 0;
const id = () => `x${++n}`;

// Lunes mañana y tarde, miércoles mañana
const semana = [f("a", 1, "09:00", "13:00"), f("b", 1, "15:00", "18:00"), f("c", 3, "09:00", "13:00")];

describe("CU-15 horas", () => {
  it("lee HH:MM y el formato de Postgres con segundos", () => {
    expect(aMinutos("09:00")).toBe(540);
    expect(aMinutos("13:00:00")).toBe(780);
    expect(aMinutos("9:05")).toBe(545);
  });
  it("rechaza horas incompletas o imposibles", () => {
    for (const x of ["", "13", "25:00", "12:60", "1:00 p. m.", null, undefined]) expect(aMinutos(x)).toBeNull();
  });
  it("09:00 a 13:00 es una franja válida (el caso del error reportado)", () => {
    expect(aMinutos("13:00")! > aMinutos("09:00")!).toBe(true);
    expect(validarSemana([{ dia: 1, inicio: "09:00", fin: "13:00" }])).toEqual({
      filas: [{ dia_semana: 1, hora_inicio: "09:00", hora_fin: "13:00" }],
    });
  });
  it("aHora da dos dígitos", () => {
    expect(aHora(545)).toBe("09:05");
    expect(aHora(0)).toBe("00:00");
  });
});

describe("CU-15 crear arrastrando", () => {
  it("arrastrar hacia abajo crea del ancla al puntero, ajustado a 15 minutos", () =>
    expect(franjaNueva([], 2, h("09:07"), h("12:50"))).toEqual({ inicio: h("09:00"), fin: h("13:00") }));
  it("arrastrar hacia arriba también funciona", () =>
    expect(franjaNueva([], 2, h("13:00"), h("09:10"))).toEqual({ inicio: h("09:00"), fin: h("13:15") }));
  it("un clic crea una hora", () => expect(franjaNueva([], 2, h("10:20"), h("10:20"))).toEqual({ inicio: h("10:15"), fin: h("11:15") }));
  it("se recorta contra la franja siguiente", () =>
    expect(franjaNueva(semana, 1, h("13:30"), h("17:00"))).toEqual({ inicio: h("13:30"), fin: h("15:00") }));
  it("un clic pegado a la franja siguiente se corre hacia atrás", () =>
    expect(franjaNueva(semana, 1, h("14:45"), h("14:45"))).toEqual({ inicio: h("14:00"), fin: h("15:00") }));
  it("no crea encima de otra franja", () => expect(franjaNueva(semana, 1, h("10:00"), h("11:00"))).toBeNull());
  it("hueco: libre entre dos franjas", () => expect(hueco(semana, 1, h("14:00"))).toEqual({ desde: h("13:00"), hasta: h("15:00") }));
});

describe("CU-15 mover y estirar", () => {
  it("mueve dentro del día", () => expect(mover(semana, "c", 60)).toMatchObject({ inicio: h("10:00"), fin: h("14:00") }));
  it("mueve a otro día libre conservando la duración", () =>
    expect(mover(semana, "c", 0, 5)).toMatchObject({ dia: 5, inicio: h("09:00"), fin: h("13:00") }));
  it("no deja mover encima de otra franja", () => expect(mover(semana, "a", 0, 3)).toBeNull());
  it("no se sale del día", () => expect(mover(semana, "b", 10 * 60)!.fin).toBe(FIN_DEL_DIA));
  it("estirar el término se detiene en la franja vecina", () => expect(estirar(semana, "a", "fin", h("16:00"))!.fin).toBe(h("15:00")));
  it("estirar el inicio hacia atrás se detiene en la franja anterior", () =>
    expect(estirar(semana, "b", "inicio", h("10:00"))!.inicio).toBe(h("13:00")));
  it("encoger respeta 15 minutos mínimos", () => expect(estirar(semana, "a", "fin", h("08:00"))).toMatchObject({ inicio: h("09:00"), fin: h("09:15") }));
  it("cabe ignora a la propia franja", () => expect(cabe(semana, { ...semana[0], fin: h("12:00") })).toBe(true));
});

describe("CU-15 copiar y repetir", () => {
  it("copiar un día deja los destinos iguales y reemplaza lo que tenían", () => {
    const r = copiarDia(semana, 1, [3, 4], id);
    expect(r.filter((x) => x.dia === 3).map((x) => [aHora(x.inicio), aHora(x.fin)])).toEqual([
      ["09:00", "13:00"],
      ["15:00", "18:00"],
    ]);
    expect(r.filter((x) => x.dia === 4)).toHaveLength(2);
    expect(r.filter((x) => x.dia === 1)).toHaveLength(2);
  });
  it("copiar un día sobre sí mismo no cambia nada", () => expect(firma(copiarDia(semana, 1, [1], id))).toBe(firma(semana)));
  it("repetir una franja salta los días donde chocaría", () => {
    const r = repetir(semana, "b", [2, 3, 4], id);
    expect(r.saltados).toEqual([]);
    const r2 = repetir(semana, "a", [3, 5], id);
    expect(r2.saltados).toEqual([3]);
    expect(r2.franjas.filter((x) => x.dia === 5)).toHaveLength(1);
  });
});

describe("CU-15 resumen", () => {
  it("cuenta las horas de la semana", () => expect(minutosSemana(semana) / 60).toBe(11));
  it("la grilla va de 07 a 21 y se amplía si hace falta", () => {
    expect(rangoVisible(semana)).toEqual({ desde: 7 * 60, hasta: 21 * 60 });
    expect(rangoVisible([f("z", 6, "06:30", "22:10")])).toEqual({ desde: 6 * 60, hasta: 23 * 60 });
  });
  it("la firma no depende del orden ni de los ids", () =>
    expect(firma([...semana].reverse().map((x, i) => ({ ...x, id: String(i) })))).toBe(firma(semana)));
  it("lee las filas de la base", () =>
    expect(desdeFilas([{ id: "1", dia_semana: 1, hora_inicio: "09:00:00", hora_fin: "13:00:00" }])).toEqual([f("1", 1, "09:00", "13:00")]));
});

describe("CU-15 validarSemana (lo que llega al servidor)", () => {
  it("acepta una semana vacía", () => expect(validarSemana([])).toEqual({ filas: [] }));
  it("acepta minutos o texto", () =>
    expect(validarSemana([{ dia: 0, inicio: 600, fin: "11:30" }])).toEqual({ filas: [{ dia_semana: 0, hora_inicio: "10:00", hora_fin: "11:30" }] }));
  it("ordena de lunes a domingo", () => {
    const r = validarSemana([{ dia: 0, inicio: "09:00", fin: "10:00" }, { dia: 1, inicio: "09:00", fin: "10:00" }]);
    expect("filas" in r && r.filas.map((x) => x.dia_semana)).toEqual([1, 0]);
  });
  it("rechaza una franja al revés con un mensaje claro", () =>
    expect(validarSemana([{ dia: 1, inicio: "13:00", fin: "09:00" }])).toEqual({
      error: "La franja de 13:00 termina antes de empezar. Revisa la hora de término.",
    }));
  it("rechaza franjas que se cruzan", () =>
    expect(validarSemana([{ dia: 2, inicio: "09:00", fin: "13:00" }, { dia: 2, inicio: "12:00", fin: "14:00" }])).toHaveProperty("error"));
  it("acepta franjas pegadas", () =>
    expect(validarSemana([{ dia: 2, inicio: "09:00", fin: "13:00" }, { dia: 2, inicio: "13:00", fin: "14:00" }])).toHaveProperty("filas"));
  it("rechaza entradas armadas a mano", () => {
    for (const x of [null, "texto", {}, [{ dia: 7, inicio: "09:00", fin: "10:00" }], [{ dia: 1, inicio: "x", fin: "10:00" }], [{ dia: 1.5, inicio: 0, fin: 60 }], [{ dia: 1, inicio: -60, fin: 60 }]])
      expect(validarSemana(x)).toHaveProperty("error");
  });
  it("limita la cantidad de franjas", () =>
    expect(validarSemana(Array.from({ length: 61 }, (_, i) => ({ dia: i % 7, inicio: i * 10, fin: i * 10 + 5 })))).toHaveProperty("error"));
});
