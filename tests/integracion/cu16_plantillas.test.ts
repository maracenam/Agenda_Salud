/**
 * CU-16 integral: plantillas de ficha contra Supabase local real (Auth + API + RLS +
 * activar_plantilla_ficha). Simula lo que hacen las acciones del panel: crear desde una
 * predeterminada, activarla, quitar un campo y guardar una ficha sin perder lo ya escrito.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { datosDelModulo, leerCampos } from "@/lib/especialidades";
import { actualizarRetirados, aFila, camposRetirados, copiar, fusionarDatos, plantillaDesdeFila, predeterminada, validarPlantilla } from "@/lib/plantillas";
import { cliente, crearCuenta, lunes, profesionalLista, stackDisponible } from "./apoyo";

const disponible = await stackDisponible();

describe.skipIf(!disponible)("CU-16: plantillas de ficha clínica", () => {
  let pro: Awaited<ReturnType<typeof profesionalLista>>;
  let otra: Awaited<ReturnType<typeof profesionalLista>>;
  let ana: Awaited<ReturnType<typeof crearCuenta>>;
  let plantillaId = "";

  beforeAll(async () => {
    pro = await profesionalLista("matroneria", "Marta Matrona");
    otra = await profesionalLista("kinesiologia", "Kira Kine");
    ana = await crearCuenta({ rol: "paciente", nombre: "Ana Prenatal" });
    expect((await ana.c.rpc("reservar_cita", { p_servicio: pro.servicio, p_inicio: lunes(9).iso })).error).toBeNull();
    // Ficha existente, escrita antes de que existieran las plantillas.
    const f = await pro.c.from("fichas").insert({
      profesional_id: pro.id,
      paciente_id: ana.id,
      diagnostico: "Embarazo 12 semanas",
      datos_especialidad: { matroneria: { gestas: 1, fur: "2026-09-01", ultimo_pap: "2025-03-01", metodo_anticonceptivo: "Ninguno" } },
    });
    expect(f.error).toBeNull();
  });

  it("copia una predeterminada a sus plantillas y la activa", async () => {
    const pre = predeterminada("matroneria-prenatal")!;
    const { data, error } = await pro.c
      .from("plantillas_ficha")
      .insert({ profesional_id: pro.id, origen: pre.clave, ...aFila(copiar(pre, pre.nombre)) })
      .select("id")
      .single();
    expect(error).toBeNull();
    plantillaId = data!.id;
    expect((await pro.c.rpc("activar_plantilla_ficha", { p_plantilla: plantillaId })).error).toBeNull();
    const { data: activa } = await pro.c.from("plantillas_ficha").select("nombre").eq("activa", true).single();
    expect(activa?.nombre).toBe("Matronería: control prenatal");
  });

  it("agrega un campo propio, quita otro y la base recuerda el nombre del que quitó", async () => {
    const { data: fila } = await pro.c.from("plantillas_ficha").select("*").eq("id", plantillaId).single();
    const antes = plantillaDesdeFila(fila!);
    const entrada = {
      ...antes,
      ficha: [...antes.ficha.filter((c) => c.clave !== "riesgo_obstetrico"), { clave: "consultorio", etiqueta: "Consultorio de origen", tipo: "texto", filas: 1, max: 200 }],
    };
    const v = validarPlantilla(entrada);
    expect(v).toHaveProperty("ok");
    if (!("ok" in v)) return;
    const retirados = actualizarRetirados(antes, v.ok);
    expect(retirados).toEqual([{ clave: "riesgo_obstetrico", etiqueta: "Riesgo obstétrico" }]);
    const u = await pro.c.from("plantillas_ficha").update(aFila({ ...v.ok, retirados })).eq("id", plantillaId);
    expect(u.error).toBeNull();
  });

  it("al guardar la ficha con la plantilla nueva, lo escrito en campos que ya no están no se pierde", async () => {
    const { data: fila } = await pro.c.from("plantillas_ficha").select("*").eq("id", plantillaId).single();
    const p = plantillaDesdeFila(fila!);
    const { data: ficha } = await pro.c.from("fichas").select("datos_especialidad").eq("paciente_id", ana.id).single();
    const previos = ficha!.datos_especialidad as Record<string, unknown>;
    const anteriores = datosDelModulo(previos, "matroneria");
    const form = new FormData();
    form.set("esp_gestas", "2");
    form.set("esp_fur", "2026-09-01");
    form.set("esp_consultorio", "CESFAM Ñuñoa");
    const leido = leerCampos(p.ficha, form, "esp_");
    expect(leido).toHaveProperty("datos");
    if (!("datos" in leido)) return;
    const u = await pro.c
      .from("fichas")
      .update({ datos_especialidad: { ...previos, matroneria: fusionarDatos(anteriores, p.ficha, leido.datos) } })
      .eq("paciente_id", ana.id);
    expect(u.error).toBeNull();
    const { data: despues } = await pro.c.from("fichas").select("diagnostico, datos_especialidad").eq("paciente_id", ana.id).single();
    const d = datosDelModulo(despues!.datos_especialidad, "matroneria");
    expect(d).toEqual({ gestas: 2, fur: "2026-09-01", consultorio: "CESFAM Ñuñoa", ultimo_pap: "2025-03-01", metodo_anticonceptivo: "Ninguno" });
    expect(despues!.diagnostico).toBe("Embarazo 12 semanas");
    // Y se muestran con su nombre como "campos que ya no usas"
    expect(camposRetirados(d, p).map((r) => r.etiqueta)).toEqual(["Último PAP", "Método anticonceptivo"]);
  });

  it("borrar la plantilla en uso no toca las fichas y la profesional vuelve a la predeterminada", async () => {
    const del = await pro.c.from("plantillas_ficha").delete().eq("id", plantillaId).select("activa");
    expect(del.data).toEqual([{ activa: true }]);
    const { data: activas } = await pro.c.from("plantillas_ficha").select("id").eq("activa", true);
    expect(activas).toEqual([]);
    const { data: ficha } = await pro.c.from("fichas").select("datos_especialidad").eq("paciente_id", ana.id).single();
    expect(datosDelModulo(ficha!.datos_especialidad, "matroneria").consultorio).toBe("CESFAM Ñuñoa");
  });

  it("otra profesional, una paciente y un anónimo no ven ni tocan plantillas ajenas", async () => {
    const { data: nueva } = await pro.c.from("plantillas_ficha").insert({ profesional_id: pro.id, nombre: "Privada" }).select("id").single();
    for (const c of [otra.c, ana.c, cliente()]) {
      const { data } = await c.from("plantillas_ficha").select("id").eq("id", nueva!.id);
      expect(data ?? []).toEqual([]);
      await c.from("plantillas_ficha").update({ nombre: "Hackeada" }).eq("id", nueva!.id);
      await c.from("plantillas_ficha").delete().eq("id", nueva!.id);
    }
    const { data: sigue } = await pro.c.from("plantillas_ficha").select("nombre").eq("id", nueva!.id).single();
    expect(sigue?.nombre).toBe("Privada");
    expect((await otra.c.rpc("activar_plantilla_ficha", { p_plantilla: nueva!.id })).error?.message).toBe("Plantilla no encontrada");
    expect((await ana.c.rpc("activar_plantilla_ficha", { p_plantilla: null })).error).not.toBeNull();
    expect((await cliente().rpc("activar_plantilla_ficha", { p_plantilla: null })).error).not.toBeNull();
  });

  it("no deja pasar de 30 plantillas por profesional", async () => {
    const { count } = await otra.c.from("plantillas_ficha").select("id", { count: "exact", head: true });
    const faltan = 30 - (count ?? 0);
    const filas = Array.from({ length: faltan }, (_, i) => ({ profesional_id: otra.id, nombre: `Plantilla ${i}` }));
    expect((await otra.c.from("plantillas_ficha").insert(filas)).error).toBeNull();
    const extra = await otra.c.from("plantillas_ficha").insert({ profesional_id: otra.id, nombre: "Una más" });
    expect(extra.error?.message).toContain("hasta 30 plantillas");
  });
});
