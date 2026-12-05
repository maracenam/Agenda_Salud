/**
 * Lugares desde Mi perfil, integral: la acción real `guardarLugar` contra Supabase local.
 * Desde el perfil no redirige (así no se pierde lo escrito en el formulario), guarda en la misma
 * tabla `lugares` que Horarios y lugares, y el lugar principal sigue alimentando la dirección del
 * perfil. Sin `desde=perfil` se comporta como siempre y vuelve a Horarios y lugares.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { crearCuenta, stackDisponible, type Cliente } from "./apoyo";

const sesion = vi.hoisted(() => ({ actual: null as null | { id: string; supabase: unknown } }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/email", () => ({ avisarDerivacion: vi.fn() }));
vi.mock("@/lib/sesion", () => ({
  requerirProfesional: async () => {
    if (!sesion.actual) throw new Error("sin sesión");
    return { ...sesion.actual, perfil: { rol: "profesional" } };
  },
}));

const disponible = await stackDisponible();
const { guardarLugar } = await import("@/app/panel/acciones");

const fd = (datos: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(datos)) f.set(k, v);
  return f;
};

describe.skipIf(!disponible)("Lugares desde Mi perfil", () => {
  let pro: { c: Cliente; id: string };
  let otra: { c: Cliente; id: string };
  let principal = "";

  beforeAll(async () => {
    pro = await crearCuenta({ rol: "profesional", nombre: "Paula Perfil", especialidad: "psicologia" });
    otra = await crearCuenta({ rol: "profesional", nombre: "Olga Otra", especialidad: "matroneria" });
    await pro.c.from("profesionales").update({ titulo: "Psicóloga clínica", bio: "Texto que no se debe tocar" }).eq("id", pro.id);
    const { data } = await pro.c.from("lugares").select("id").eq("profesional_id", pro.id).single();
    principal = data!.id;
    sesion.actual = { id: pro.id, supabase: pro.c };
  });

  it("toda profesional nueva ya tiene un lugar que ver en el perfil", async () => {
    const { data } = await pro.c.from("lugares").select("nombre, activo").eq("profesional_id", pro.id);
    expect(data).toHaveLength(1);
    expect(data![0].activo).toBe(true);
  });

  it("editar el lugar principal desde el perfil no redirige y actualiza la dirección del perfil", async () => {
    const r = await guardarLugar(fd({ desde: "perfil", lugar: principal, nombre: "Consulta Providencia", direccion: "Av. Providencia 2344", comuna: "Providencia" }));
    expect(r).toEqual({ ok: "Lugar guardado." });
    const { data: p } = await pro.c.from("profesionales").select("direccion, comuna, titulo, bio").eq("id", pro.id).single();
    expect(p).toMatchObject({ direccion: "Av. Providencia 2344", comuna: "Providencia" });
    // El resto del perfil no se toca
    expect(p).toMatchObject({ titulo: "Psicóloga clínica", bio: "Texto que no se debe tocar" });
  });

  it("agregar un lugar desde el perfil lo deja en la misma tabla, sin cambiar el principal", async () => {
    const r = await guardarLugar(fd({ desde: "perfil", nombre: "Centro Médico Norte", direccion: "Av. Recoleta 500", comuna: "Recoleta", indicaciones: "Piso 3" }));
    expect(r).toEqual({ ok: "Lugar agregado." });
    const { data } = await pro.c.from("lugares").select("nombre, comuna, indicaciones, activo").eq("profesional_id", pro.id).order("creado_en");
    expect(data!.map((l) => l.nombre)).toEqual(["Consulta Providencia", "Centro Médico Norte"]);
    expect(data![1]).toMatchObject({ comuna: "Recoleta", indicaciones: "Piso 3", activo: true });
    const { data: p } = await pro.c.from("profesionales").select("comuna").eq("id", pro.id).single();
    expect(p!.comuna).toBe("Providencia");
  });

  it("los errores vuelven al diálogo con el campo, sin redirigir", async () => {
    expect(await guardarLugar(fd({ desde: "perfil", nombre: "" }))).toEqual({ error: expect.stringContaining("nombre"), campo: "nombre" });
    expect(await guardarLugar(fd({ desde: "perfil", nombre: "centro médico norte" }))).toEqual({ error: "Ya tienes un lugar con ese nombre.", campo: "nombre" });
    expect(await guardarLugar(fd({ desde: "perfil", nombre: "X", comuna: "c".repeat(81) }))).toMatchObject({ campo: "comuna" });
    expect(await guardarLugar(fd({ desde: "perfil", lugar: "no-es-uuid", nombre: "X" }))).toEqual({ error: "Lugar no válido." });
  });

  it("no se puede editar el lugar de otra profesional aunque se mande su id", async () => {
    const { data: ajeno } = await otra.c.from("lugares").select("id, nombre").eq("profesional_id", otra.id).single();
    const r = await guardarLugar(fd({ desde: "perfil", lugar: ajeno!.id, nombre: "Robado" }));
    // La actualización filtra por dueña: no toca nada.
    expect(r).toEqual({ ok: "Lugar guardado." });
    const { data: sigue } = await otra.c.from("lugares").select("nombre").eq("id", ajeno!.id).single();
    expect(sigue!.nombre).toBe(ajeno!.nombre);
  });

  it("sin desde=perfil sigue volviendo a Horarios y lugares", async () => {
    await expect(guardarLugar(fd({ nombre: "Consulta Sur", comuna: "San Miguel" }))).rejects.toMatchObject({
      digest: expect.stringContaining("/panel/horarios?ok=Lugar%20agregado."),
    });
  });
});
