// CU-16: plantillas de ficha clínica. Validación, claves, campos retirados y fusión de datos.
import { describe, expect, it } from "vitest";
import { leerCampos, moduloDe, SLUGS_CON_MODULO } from "@/lib/especialidades";
import {
  actualizarRetirados,
  admitirPrevios,
  campoNuevo,
  camposRetirados,
  claveDesde,
  copiar,
  fusionarDatos,
  LIMITES,
  plantillaDesdeFila,
  plantillaPorDefecto,
  PREDETERMINADAS,
  predeterminada,
  predeterminadasPara,
  validarPlantilla,
  visible,
} from "@/lib/plantillas";

const valida = (extra: Record<string, unknown> = {}) => ({
  nombre: "Control prenatal",
  descripcion: "",
  ficha: [{ clave: "fur", etiqueta: "FUR", tipo: "fecha" }],
  atencion: [{ clave: "peso", etiqueta: "Peso", tipo: "numero", min: 20, max: 250, paso: 0.1, unidad: "kg" }],
  ocultos: [],
  ...extra,
});

describe("CU-16 plantillas predeterminadas", () => {
  it("hay una por cada especialidad con módulo, más la general", () => {
    for (const slug of SLUGS_CON_MODULO) expect(predeterminada(slug)?.ficha).toEqual(moduloDe(slug).ficha);
    expect(predeterminada("general")).not.toBeNull();
  });
  it("incluye variantes (control prenatal, ginecología, psicología infanto-juvenil, nutrición deportiva)", () => {
    for (const c of ["matroneria-prenatal", "matroneria-ginecologia", "psicologia-infantil", "nutricion-deportiva"]) expect(predeterminada(c)).not.toBeNull();
  });
  it("todas las predeterminadas pasan la misma validación que una plantilla propia", () => {
    for (const p of PREDETERMINADAS) expect(validarPlantilla(p), p.clave).toHaveProperty("ok");
  });
  it("las claves de las predeterminadas son únicas", () => {
    expect(new Set(PREDETERMINADAS.map((p) => p.clave)).size).toBe(PREDETERMINADAS.length);
  });
  it("sin plantilla propia se usa la de la especialidad, o la general", () => {
    expect(plantillaPorDefecto("matroneria").clave).toBe("matroneria");
    expect(plantillaPorDefecto("veterinaria").clave).toBe("general");
    expect(plantillaPorDefecto(null).clave).toBe("general");
  });
  it("muestra primero las de la especialidad de la profesional", () => {
    const { propias, otras } = predeterminadasPara("matroneria");
    expect(propias.map((p) => p.clave)).toEqual(["matroneria", "matroneria-prenatal", "matroneria-ginecologia"]);
    expect(otras.some((p) => p.especialidad === "matroneria")).toBe(false);
    expect(otras[0].clave).toBe("general");
  });
});

describe("CU-16 claveDesde", () => {
  it("convierte el nombre en una clave sin tildes ni espacios", () => {
    expect(claveDesde("Último PAP", [])).toBe("ultimo_pap");
    expect(claveDesde("Frecuencia cardíaca (lpm)", [])).toBe("frecuencia_cardiaca_lpm");
  });
  it("no repite claves", () => {
    expect(claveDesde("Peso", ["peso"])).toBe("peso_2");
    expect(claveDesde("Peso", ["peso", "peso_2"])).toBe("peso_3");
  });
  it("siempre empieza con letra y evita claves peligrosas", () => {
    expect(claveDesde("123", [])).toBe("campo_123");
    expect(claveDesde("¿?", [])).toBe("campo");
    expect(claveDesde("constructor", [])).toBe("constructor_2");
    expect(claveDesde("__proto__", [])).toBe("proto");
  });
  it("respeta el largo máximo", () => {
    expect(claveDesde("x".repeat(200), []).length).toBeLessThanOrEqual(40);
  });
});

describe("CU-16 validarPlantilla", () => {
  it("acepta una plantilla correcta y descarta propiedades desconocidas", () => {
    const r = validarPlantilla(valida({ rol: "admin", ficha: [{ clave: "fur", etiqueta: "FUR", tipo: "fecha", onclick: "x" }] }));
    expect(r).toEqual({ ok: { nombre: "Control prenatal", descripcion: "", ficha: [{ clave: "fur", etiqueta: "FUR", tipo: "fecha" }], atencion: valida().atencion, ocultos: [] } });
  });
  it("exige nombre", () => {
    expect(validarPlantilla(valida({ nombre: " " }))).toEqual({ error: "Ponle un nombre a la plantilla." });
    expect(validarPlantilla(valida({ nombre: "x".repeat(81) }))).toHaveProperty("error");
  });
  it("rechaza lo que no es un objeto", () => {
    expect(validarPlantilla(null)).toHaveProperty("error");
    expect(validarPlantilla([])).toHaveProperty("error");
    expect(validarPlantilla(valida({ ficha: "fur" }))).toHaveProperty("error");
  });
  it("rechaza claves no válidas o repetidas, y nombres repetidos", () => {
    expect(validarPlantilla(valida({ ficha: [{ clave: "__proto__", etiqueta: "X", tipo: "fecha" }] }))).toHaveProperty("error");
    expect(validarPlantilla(valida({ ficha: [{ clave: "Mayus", etiqueta: "X", tipo: "fecha" }] }))).toHaveProperty("error");
    expect(validarPlantilla(valida({ ficha: [{ clave: "a", etiqueta: "A", tipo: "fecha" }, { clave: "a", etiqueta: "B", tipo: "fecha" }] }))).toHaveProperty("error");
    expect(validarPlantilla(valida({ ficha: [{ clave: "a", etiqueta: "Peso", tipo: "fecha" }, { clave: "b", etiqueta: "peso", tipo: "fecha" }] }))).toHaveProperty("error");
  });
  it("exige un nombre en cada campo y limpia caracteres de control", () => {
    expect(validarPlantilla(valida({ ficha: [{ clave: "a", etiqueta: "", tipo: "fecha" }] }))).toHaveProperty("error");
    const r = validarPlantilla(valida({ ficha: [{ clave: "a", etiqueta: "Hola\u0000 \n mundo", tipo: "fecha" }] }));
    expect("ok" in r && r.ok.ficha[0].etiqueta).toBe("Hola mundo");
  });
  it("valida números: rango, decimales y unidad", () => {
    const n = (c: Record<string, unknown>) => validarPlantilla(valida({ atencion: [{ clave: "x", etiqueta: "X", tipo: "numero", ...c }] }));
    expect(n({ min: 10, max: 5 })).toHaveProperty("error");
    expect(n({ min: 0 })).toHaveProperty("error");
    expect(n({ min: 0, max: 1e9 })).toHaveProperty("error");
    expect(n({ min: 0, max: 10, paso: 0.5 })).toHaveProperty("error");
    expect(n({ min: 0, max: 10, unidad: "x".repeat(13) })).toHaveProperty("error");
    expect(n({ min: "0", max: "10,5", paso: 0.1 })).toEqual({ ok: expect.objectContaining({ atencion: [{ clave: "x", etiqueta: "X", tipo: "numero", min: 0, max: 10.5, paso: 0.1 }] }) });
  });
  it("valida listas de opciones", () => {
    const o = (opciones: unknown) => validarPlantilla(valida({ ficha: [{ clave: "x", etiqueta: "X", tipo: "opcion", opciones }] }));
    expect(o(["Sí"])).toHaveProperty("error");
    expect(o(["Sí", "sí"])).toHaveProperty("error");
    expect(o(Array.from({ length: 21 }, (_, i) => `O${i}`))).toHaveProperty("error");
    expect(o("Sí,No")).toHaveProperty("error");
    expect(o([" Sí ", "No", ""])).toEqual({ ok: expect.objectContaining({ ficha: [{ clave: "x", etiqueta: "X", tipo: "opcion", opciones: ["Sí", "No"] }] }) });
  });
  it("valida textos: alto y largo", () => {
    const t = (c: Record<string, unknown>) => validarPlantilla(valida({ ficha: [{ clave: "x", etiqueta: "X", tipo: "texto", ...c }] }));
    expect(t({ filas: 0 })).toHaveProperty("error");
    expect(t({ filas: 7 })).toHaveProperty("error");
    expect(t({ max: 5000 })).toHaveProperty("error");
    expect(t({})).toEqual({ ok: expect.objectContaining({ ficha: [{ clave: "x", etiqueta: "X", tipo: "texto", filas: 1, max: 500 }] }) });
  });
  it("rechaza tipos desconocidos", () => {
    expect(validarPlantilla(valida({ ficha: [{ clave: "x", etiqueta: "X", tipo: "archivo" }] }))).toHaveProperty("error");
  });
  it("respeta el máximo de campos por sección", () => {
    const muchos = (n: number) => Array.from({ length: n }, (_, i) => ({ clave: `c${i}`, etiqueta: `C${i}`, tipo: "fecha" }));
    expect(validarPlantilla(valida({ ficha: muchos(LIMITES.camposFicha) }))).toHaveProperty("ok");
    expect(validarPlantilla(valida({ ficha: muchos(LIMITES.camposFicha + 1) }))).toHaveProperty("error");
    expect(validarPlantilla(valida({ atencion: muchos(LIMITES.camposAtencion + 1) }))).toHaveProperty("error");
  });
  it("solo acepta ocultar campos comunes conocidos, y nunca alergias", () => {
    const r = validarPlantilla(valida({ ocultos: ["ficha.tratamiento", "ficha.alergias", "atencion.motivo", "atencion.notas", "x"] }));
    expect("ok" in r && r.ok.ocultos).toEqual(["ficha.tratamiento", "atencion.notas"]);
    expect(visible({ ocultos: ["ficha.tratamiento"] }, "ficha.tratamiento")).toBe(false);
    expect(visible({ ocultos: [] }, "ficha.tratamiento")).toBe(true);
  });
});

describe("CU-16 quitar campos no borra datos", () => {
  const campos = moduloDe("matroneria").ficha;
  it("fusionarDatos reemplaza los campos de la plantilla y conserva los demás", () => {
    const previos = { gestas: 1, fur: "2026-09-01", campo_viejo: "dato" };
    // La profesional borró la FUR en el formulario y cambió gestas: campo_viejo no está en la plantilla.
    expect(fusionarDatos(previos, campos, { gestas: 2 })).toEqual({ gestas: 2, campo_viejo: "dato" });
  });
  it("con una plantilla vacía, nada de lo anterior se pierde", () => {
    expect(fusionarDatos({ gestas: 1 }, [], {})).toEqual({ gestas: 1 });
  });
  it("actualizarRetirados recuerda el nombre de lo que se quitó", () => {
    const antes = { ficha: campos, atencion: [], retirados: [] };
    const despues = { ficha: campos.filter((c) => c.clave !== "ultimo_pap"), atencion: [] };
    expect(actualizarRetirados(antes, despues)).toEqual([{ clave: "ultimo_pap", etiqueta: "Último PAP" }]);
  });
  it("si el campo vuelve, deja de estar retirado", () => {
    const antes = { ficha: [], atencion: [], retirados: [{ clave: "fur", etiqueta: "FUR" }] };
    expect(actualizarRetirados(antes, { ficha: campos, atencion: [] })).toEqual([]);
  });
  it("camposRetirados muestra lo escrito en campos que ya no están, con su nombre", () => {
    const p = { ficha: [], atencion: [], retirados: [{ clave: "mi_campo", etiqueta: "Mi campo" }] };
    expect(camposRetirados({ fur: "2026-09-01", mi_campo: "x", otro_dato: 3, vacio: "" }, p)).toEqual([
      { clave: "fur", etiqueta: "FUR", valor: "2026-09-01" },
      { clave: "mi_campo", etiqueta: "Mi campo", valor: "x" },
      { clave: "otro_dato", etiqueta: "Otro dato", valor: 3 },
    ]);
    expect(camposRetirados({ fur: "2026-09-01" }, { ficha: campos, atencion: [], retirados: [] })).toEqual([]);
  });
  it("admitirPrevios mantiene válidas las opciones y números ya guardados", () => {
    const c = [
      { clave: "riesgo", etiqueta: "Riesgo", tipo: "opcion" as const, opciones: ["Bajo", "Alto"] },
      { clave: "eva", etiqueta: "EVA", tipo: "numero" as const, min: 0, max: 10 },
    ];
    const ajustados = admitirPrevios(c, { riesgo: "Medio", eva: 12 });
    expect(ajustados[0]).toMatchObject({ opciones: ["Bajo", "Alto", "Medio"] });
    expect(ajustados[1]).toMatchObject({ min: 0, max: 12 });
    const f = new FormData();
    f.set("esp_riesgo", "Medio");
    f.set("esp_eva", "12");
    expect(leerCampos(ajustados, f, "esp_")).toEqual({ datos: { riesgo: "Medio", eva: 12 } });
    // Pero un valor nuevo inventado sigue rechazado
    f.set("esp_riesgo", "Inventado");
    expect(leerCampos(ajustados, f, "esp_")).toHaveProperty("error");
  });
});

describe("CU-16 copiar y leer desde la base", () => {
  it("copiar no arrastra retirados ni referencias compartidas", () => {
    const pre = predeterminada("matroneria-prenatal")!;
    const c = copiar(pre, pre.nombre);
    expect(c).not.toHaveProperty("clave");
    expect(c.retirados).toEqual([]);
    c.ficha[0].etiqueta = "cambiada";
    expect(pre.ficha[0].etiqueta).toBe("Gestas");
    expect(copiar({ ...pre, retirados: [{ clave: "a", etiqueta: "A" }] }).nombre).toBe("Matronería: control prenatal (copia)");
  });
  it("plantillaDesdeFila descarta campos dañados sin caerse", () => {
    const p = plantillaDesdeFila({
      nombre: "Mía",
      campos_ficha: [{ clave: "fur", etiqueta: "FUR", tipo: "fecha" }, { clave: "x", tipo: "raro" }, "basura", null],
      campos_atencion: "no es lista",
      ocultos: ["ficha.tratamiento", "ficha.alergias"],
      retirados: [{ clave: "ok", etiqueta: "Ok" }, { clave: "MAL", etiqueta: "x" }, 4],
    });
    expect(p.ficha).toEqual([{ clave: "fur", etiqueta: "FUR", tipo: "fecha" }]);
    expect(p.atencion).toEqual([]);
    expect(p.ocultos).toEqual(["ficha.tratamiento"]);
    expect(p.retirados).toEqual([{ clave: "ok", etiqueta: "Ok" }]);
  });
  it("campoNuevo crea campos válidos de cada tipo", () => {
    for (const tipo of ["texto", "numero", "fecha", "opcion"] as const) {
      const c = campoNuevo(tipo, "Nuevo campo", ["nuevo_campo"]);
      expect(c.clave).toBe("nuevo_campo_2");
      expect(validarPlantilla(valida({ ficha: [c] }))).toHaveProperty("ok");
    }
  });
});
