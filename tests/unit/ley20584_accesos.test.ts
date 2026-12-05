import { describe, expect, it } from "vitest";
import { describirAcceso, esToken, estadoAutorizacion, quienAccedio, validarAutorizacion } from "@/lib/accesos";

describe("Ley 20.584: registro de accesos", () => {
  it("describe cada acción en palabras de la paciente", () => {
    expect(describirAcceso({ accion: "lectura", detalle: null })).toBe("Abrió la ficha");
    expect(describirAcceso({ accion: "registro_atencion", detalle: null })).toBe("Registró una atención");
    expect(describirAcceso({ accion: "autorizar", detalle: "Carla" })).toBe("Dio permiso a Carla");
    expect(describirAcceso({ accion: "revocar", detalle: "Carla" })).toBe("Quitó el permiso a Carla");
    expect(describirAcceso({ accion: "autorizar_resumen", detalle: "Nora Núñez" })).toBe("Dejó ver el resumen de derivación a Nora Núñez");
    expect(describirAcceso({ accion: "lectura_resumen", detalle: null })).toBe("Leyó el resumen de derivación");
  });

  it("muestra 'Tú' cuando quien mira es quien accedió, y en calidad de qué", () => {
    expect(quienAccedio({ actor_id: "a", actor_nombre: "Ana", como: "titular" }, "a")).toEqual({ nombre: "Tú", calidad: "Paciente" });
    expect(quienAccedio({ actor_id: "c", actor_nombre: "Carla", como: "tercero" }, "a")).toEqual({ nombre: "Carla", calidad: "Persona autorizada" });
    expect(quienAccedio({ actor_id: "m", actor_nombre: "Marta", como: "profesional" }, "a").calidad).toBe("Profesional tratante");
    expect(quienAccedio({ actor_id: "n", actor_nombre: "Nora", como: "colega" }, "a").calidad).toBe("Colega a quien te derivaron");
  });
});

describe("Ley 20.584: permisos a terceros", () => {
  const ahora = Date.parse("2026-12-05T12:00:00Z");
  const base = { aceptada_en: null, revocada_en: null, invitacion_vence: "2026-12-19T12:00:00Z" };

  it("distingue invitación pendiente, vencida, permiso activo y revocado", () => {
    expect(estadoAutorizacion(base, ahora)).toBe("pendiente");
    expect(estadoAutorizacion({ ...base, invitacion_vence: "2026-12-01T00:00:00Z" }, ahora)).toBe("vencida");
    expect(estadoAutorizacion({ ...base, aceptada_en: "2026-12-02T00:00:00Z" }, ahora)).toBe("activa");
    expect(estadoAutorizacion({ ...base, aceptada_en: "2026-12-02T00:00:00Z", revocada_en: "2026-12-03T00:00:00Z" }, ahora)).toBe("revocada");
  });

  it("valida el formulario y normaliza el correo", () => {
    const r = validarAutorizacion({ nombre: " Carla ", email: " Carla@Mail.CL ", relacion: "Hija", alcance: "todas" });
    expect(r).toEqual({ ok: { nombre: "Carla", email: "carla@mail.cl", relacion: "Hija", profesional: null } });
    const id = "6f1c2d3e-0000-4000-8000-000000000001";
    expect(validarAutorizacion({ nombre: "Carla", email: "c@m.cl", relacion: "", alcance: id })).toEqual({ ok: { nombre: "Carla", email: "c@m.cl", relacion: null, profesional: id } });
  });

  it("rechaza datos inválidos indicando el campo", () => {
    expect(validarAutorizacion({ nombre: "C", email: "c@m.cl", relacion: "", alcance: "" })).toMatchObject({ campo: "nombre" });
    expect(validarAutorizacion({ nombre: "Carla", email: "carla", relacion: "", alcance: "" })).toMatchObject({ campo: "email" });
    expect(validarAutorizacion({ nombre: "Carla", email: "c@m.cl", relacion: "x".repeat(61), alcance: "" })).toMatchObject({ campo: "relacion" });
    expect(validarAutorizacion({ nombre: "Carla", email: "c@m.cl", relacion: "", alcance: "'; drop" })).toMatchObject({ campo: "alcance" });
  });

  it("solo acepta enlaces con el formato del token", () => {
    expect(esToken("a".repeat(64))).toBe(true);
    expect(esToken("a".repeat(63))).toBe(false);
    expect(esToken("Z".repeat(64))).toBe(false);
    expect(esToken(undefined)).toBe(false);
  });
});
