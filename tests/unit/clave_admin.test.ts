// La clave secreta pegada en Vercel con comillas, espacios o el nombre de la variable sigue funcionando
import { describe, expect, it } from "vitest";
import { limpiarClave } from "@/lib/supabase/admin";

describe("limpiarClave", () => {
  it.each([
    ["sb_secret_abc123", "sb_secret_abc123"],
    ["  sb_secret_abc123\n", "sb_secret_abc123"],
    ['"sb_secret_abc123"', "sb_secret_abc123"],
    ["'sb_secret_abc123'", "sb_secret_abc123"],
    ["SUPABASE_SECRET_KEY=sb_secret_abc123", "sb_secret_abc123"],
    ['SUPABASE_SECRET_KEY = "sb_secret_abc123"\r\n', "sb_secret_abc123"],
    ["sb_secret_abc\n123", "sb_secret_abc123"],
  ])("%j → %s", (entrada, salida) => {
    expect(limpiarClave(entrada)).toBe(salida);
  });
  it("vacía o ausente no crea cliente", () => {
    expect(limpiarClave(undefined)).toBeNull();
    expect(limpiarClave("   ")).toBeNull();
    expect(limpiarClave('""')).toBeNull();
  });
});
