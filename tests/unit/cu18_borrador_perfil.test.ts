/**
 * Borrador de Mi perfil: lo escrito sin guardar se recupera al volver a la página
 * (por ejemplo, después de ir a Horarios y lugares).
 */
import { describe, expect, it } from "vitest";
import { cambiosDelBorrador, claveBorrador, DURACION_BORRADOR_MS, leerBorrador, serializarBorrador } from "@/lib/borrador";

const AHORA = Date.UTC(2026, 11, 5, 19, 0);

describe("borrador del perfil", () => {
  it("guarda y recupera texto, selects, radios y checkboxes", () => {
    const campos = { titulo: "Psicóloga clínica, PUC", bio: "Ansiedad\ny duelo", especialidad_id: "7", publicado: true, recibe_bono_fonasa: false, regimen: "honorarios" };
    expect(leerBorrador(serializarBorrador(campos, AHORA), AHORA + 1000)).toEqual(campos);
  });

  it("la clave separa formularios y cuentas", () => {
    expect(claveBorrador("perfil", "a")).toBe("borrador:perfil:a");
    expect(claveBorrador("perfil", "a")).not.toBe(claveBorrador("perfil", "b"));
  });

  it("descarta borradores vencidos, del futuro, dañados o vacíos", () => {
    const s = serializarBorrador({ titulo: "x" }, AHORA);
    expect(leerBorrador(s, AHORA + DURACION_BORRADOR_MS + 1)).toBeNull();
    expect(leerBorrador(serializarBorrador({ titulo: "x" }, AHORA + 10 * 60_000), AHORA)).toBeNull();
    expect(leerBorrador("{no es json", AHORA)).toBeNull();
    expect(leerBorrador(null, AHORA)).toBeNull();
    expect(leerBorrador("", AHORA)).toBeNull();
    expect(leerBorrador(JSON.stringify({ v: 2, t: AHORA, campos: { titulo: "x" } }), AHORA)).toBeNull();
    expect(leerBorrador(JSON.stringify({ v: 1, t: "ayer", campos: { titulo: "x" } }), AHORA)).toBeNull();
    expect(leerBorrador(serializarBorrador({}, AHORA), AHORA)).toBeNull();
  });

  it("ignora nombres raros, valores que no son texto ni marca y corta textos enormes", () => {
    const crudo = JSON.stringify({
      v: 1,
      t: AHORA,
      campos: { titulo: "ok", "__proto__": "no", constructor: "no", "1abc": "no", "a b": "no", bio: "z".repeat(9000), n: 5, o: { x: 1 }, publicado: true },
    });
    const b = leerBorrador(crudo, AHORA)!;
    expect(Object.keys(b).sort()).toEqual(["bio", "publicado", "titulo"]);
    expect((b.bio as string).length).toBe(5000);
  });

  it("no acepta arreglos como campos", () => {
    expect(leerBorrador(JSON.stringify({ v: 1, t: AHORA, campos: ["a"] }), AHORA)).toBeNull();
  });

  it("solo hay algo que recuperar si difiere de lo guardado", () => {
    const pagina = { titulo: "", bio: "", publicado: false, regimen: "honorarios" };
    expect(cambiosDelBorrador({ ...pagina }, pagina)).toEqual([]);
    expect(cambiosDelBorrador({ ...pagina, bio: "Hola", publicado: true }, pagina).sort()).toEqual(["bio", "publicado"]);
    // Un campo que ya no existe en la página no cuenta
    expect(cambiosDelBorrador({ ...pagina, viejo: "x" }, pagina)).toEqual([]);
  });
});
