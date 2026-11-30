// RF-01: contraseñas al registrarse (mínimo 10, rechazo de comunes y obvias)
import { describe, expect, it } from "vitest";
import { problemaContrasena } from "@/lib/contrasena";

describe("RF-01 problemaContrasena", () => {
  it.each(["Lluvia-en-Chiloe-7", "tortuga verde salta", "K7#pq2Lm!xRz"])("acepta %s", (p) =>
    expect(problemaContrasena(p, { email: "ana.perez@correo.cl", nombre: "Ana Pérez" })).toBeNull());

  it("exige al menos 10 caracteres", () => expect(problemaContrasena("Abc#12xyz")).toMatch(/10 caracteres/));
  it("rechaza más de 72 bytes", () => expect(problemaContrasena("ñ".repeat(40))).toMatch(/larga/));

  it.each(["1234567890", "password123", "Contraseña2024!", "Matrona2025", "qwertyuiop", "colocolo1973", "!!Bienvenida01"])(
    "rechaza la común %s",
    (p) => expect(problemaContrasena(p)).toMatch(/común|secuencias/),
  );
  it("rechaza repeticiones", () => expect(problemaContrasena("aaaaaaaaab")).toMatch(/repite/));
  it("rechaza secuencias al inicio", () => expect(problemaContrasena("0123456789xyz")).toMatch(/secuencias/));
  it("rechaza si contiene el correo", () =>
    expect(problemaContrasena("xx-anaperez-99", { email: "anaperez@correo.cl" })).toMatch(/correo/));
  it("rechaza si es el nombre con números", () =>
    expect(problemaContrasena("Gertrudis1990", { nombre: "Gertrudis Soto" })).toMatch(/nombre/));
});
