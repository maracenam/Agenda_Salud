// RF-01: contraseñas al registrarse (mínimo 10, rechazo de comunes y obvias)
import { describe, expect, it } from "vitest";
import { problemaContrasena } from "@/lib/contrasena";

describe("RF-01 problemaContrasena", () => {
  it.each(["Lluvia-en-Chiloe-7", "Tortuga verde salta!9", "K7#pq2Lm!xRz"])("acepta %s", (p) =>
    expect(problemaContrasena(p, { email: "ana.perez@correo.cl", nombre: "Ana Pérez" })).toBeNull());

  it("exige al menos 10 caracteres", () => expect(problemaContrasena("Abc#12xyz")).toMatch(/10 caracteres/));
  it("rechaza más de 72 bytes", () => expect(problemaContrasena("ñ".repeat(40))).toMatch(/larga/));

  it.each(["Password123!", "Contraseña2024!", "Matrona2025#", "Colocolo1973!", "!!Bienvenida01"])(
    "rechaza la común %s",
    (p) => expect(problemaContrasena(p)).toMatch(/común|secuencias/),
  );
  it("rechaza repeticiones", () => expect(problemaContrasena("Aaaaaaaa1!")).toMatch(/repite/));
  it("rechaza secuencias al inicio", () => expect(problemaContrasena("0123456789xY!")).toMatch(/secuencias/));
  it("dice qué le falta", () => {
    expect(problemaContrasena("tortuga verde salta")).toBe("A tu contraseña le falta una mayúscula, un número y un símbolo (como ! # $ % - _ .).");
    expect(problemaContrasena("Tortugaverde9")).toMatch(/le falta un símbolo/);
    expect(problemaContrasena("TORTUGA-VERDE-9")).toMatch(/le falta una minúscula\.$/);
  });
  it("rechaza si contiene el correo", () =>
    expect(problemaContrasena("Xx-anaperez-99", { email: "anaperez@correo.cl" })).toMatch(/correo/));
  it("rechaza si es el nombre con números", () =>
    expect(problemaContrasena("Gertrudis1990!", { nombre: "Gertrudis Soto" })).toMatch(/nombre/));
});
