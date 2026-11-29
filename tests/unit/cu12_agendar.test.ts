// CU-12: la profesional agenda citas para sus pacientes desde el panel
import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { agendarCita, correoSinCuenta, DOMINIO_SIN_CORREO, formatearRut, validarPacienteNueva } from "@/lib/agendar";
import { correos, type CitaAviso } from "@/lib/email";

describe("CU-12 validar paciente nueva", () => {
  it("acepta solo el nombre y deja lo demás vacío", () => {
    expect(validarPacienteNueva({ nombre: "  Rosa   Pérez " })).toEqual({
      ok: true,
      datos: { nombre: "Rosa Pérez", email: null, telefono: null, rut: null },
    });
  });
  it("normaliza correo y RUT", () => {
    const r = validarPacienteNueva({ nombre: "Rosa Pérez", email: " Rosa@Correo.CL ", rut: "12345678-5", telefono: "+56 9 1234 5678" });
    expect(r).toEqual({ ok: true, datos: { nombre: "Rosa Pérez", email: "rosa@correo.cl", telefono: "+56 9 1234 5678", rut: "12.345.678-5" } });
  });
  it.each([
    [{ nombre: "Ro" }, "nombre"],
    [{ nombre: "x".repeat(121) }, "nombre"],
    [{ nombre: "Rosa Pérez", email: "rosa@" }, "correo"],
    [{ nombre: "Rosa Pérez", email: `a@${DOMINIO_SIN_CORREO}` }, "correo"],
    [{ nombre: "Rosa Pérez", telefono: "llámame" }, "teléfono"],
    [{ nombre: "Rosa Pérez", rut: "12.345.678-9" }, "RUT"],
  ])("rechaza %o", (entrada, palabra) => {
    const r = validarPacienteNueva(entrada);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain(palabra);
  });
  it("ignora valores que no son texto", () => {
    expect(validarPacienteNueva({ nombre: 123 as unknown as string }).ok).toBe(false);
  });
  it("formatea RUT con puntos, guion y K mayúscula", () => {
    expect(formatearRut("7.654.321k")).toBe("7.654.321-K");
    expect(formatearRut("123456785")).toBe("12.345.678-5");
  });
  it("el correo de una paciente sin correo usa un dominio reservado que no recibe emails", () => {
    expect(correoSinCuenta("abc")).toBe(`paciente-abc@${DOMINIO_SIN_CORREO}`);
    expect(DOMINIO_SIN_CORREO.endsWith(".invalid")).toBe(true);
  });
});

describe("CU-12 aviso de cita agendada", () => {
  const cita: CitaAviso = {
    id: "c1",
    inicio: "2026-12-07T12:00:00Z",
    paciente: { nombre: "Rosa", email: "rosa@t.cl" },
    profesional: { nombre: "Pía Soto", perfil: { email: "pia@t.cl" }, direccion: null, comuna: "Ñuñoa", especialidad: { nombre: "Matronería" } },
    servicio: { nombre: "Control" },
  };
  it("avisa solo a la paciente, con el nombre de su profesional y cómo crear su cuenta", () => {
    const l = correos(cita, "agendada");
    expect(l.map((c) => c.para)).toEqual(["rosa@t.cl"]);
    expect(l[0].asunto).toContain("Pía Soto te agendó una hora");
    expect(l[0].html).toContain("/registro");
    expect(l[0].html).toContain("09:00");
  });
  it("sin correo no envía nada", () => {
    expect(correos({ ...cita, paciente: { nombre: "Rosa", email: null } }, "agendada")).toEqual([]);
  });
});

/** Cliente falso con lo justo para agendarCita. */
function falsos(rpc: { data: unknown; error: unknown }, crear: { data: unknown; error: unknown } = { data: { user: { id: "u-nueva" } }, error: null }) {
  const deleteUser = vi.fn().mockResolvedValue({ error: null });
  const createUser = vi.fn().mockResolvedValue(crear);
  const eq = vi.fn().mockResolvedValue({ error: null });
  const update = vi.fn(() => ({ eq }));
  const admin = { auth: { admin: { createUser, deleteUser } }, from: vi.fn(() => ({ update })) } as unknown as SupabaseClient;
  const llamadaRpc = vi.fn().mockResolvedValue(rpc);
  const supabase = { rpc: llamadaRpc } as unknown as SupabaseClient;
  return { admin, supabase, createUser, deleteUser, update, llamadaRpc };
}

const ID = "6f1c2b8e-1111-4a4a-8888-123456789abc";
const INICIO = "2026-12-07T12:00:00.000Z";

describe("CU-12 agendarCita", () => {
  it("agenda a una paciente existente con la sesión de la profesional (no con el cliente de servidor)", async () => {
    const f = falsos({ data: { id: "cita-1" }, error: null });
    const r = await agendarCita({ supabase: f.supabase, admin: null, profesionalId: "pro", paciente: { tipo: "existente", id: ID }, servicio: "srv", inicio: INICIO });
    expect(r).toEqual({ ok: true, citaId: "cita-1", pacienteId: ID, nueva: false });
    expect(f.llamadaRpc).toHaveBeenCalledWith("agendar_desde_panel", { p_paciente: ID, p_servicio: "srv", p_inicio: INICIO, p_hora_libre: false, p_motivo: null });
  });
  it("valida antes de llamar a la base de datos", async () => {
    const f = falsos({ data: null, error: null });
    const base = { supabase: f.supabase, admin: null, profesionalId: "pro" };
    expect(await agendarCita({ ...base, paciente: { tipo: "existente", id: "x' or 1=1" }, servicio: "srv", inicio: INICIO })).toEqual({ ok: false, error: "Elige a tu paciente." });
    expect(await agendarCita({ ...base, paciente: { tipo: "existente", id: ID }, servicio: "", inicio: INICIO })).toEqual({ ok: false, error: "Elige una prestación." });
    expect(await agendarCita({ ...base, paciente: { tipo: "existente", id: ID }, servicio: "srv", inicio: "mañana" })).toEqual({ ok: false, error: "Elige una hora." });
    expect(f.llamadaRpc).not.toHaveBeenCalled();
  });
  it("registra a la paciente nueva, la marca como suya y agenda", async () => {
    const f = falsos({ data: { id: "cita-2" }, error: null });
    const datos = { nombre: "Rosa Pérez", email: "rosa@t.cl", telefono: null, rut: null };
    const r = await agendarCita({ supabase: f.supabase, admin: f.admin, profesionalId: "pro", paciente: { tipo: "nueva", datos }, servicio: "srv", inicio: INICIO });
    expect(r).toEqual({ ok: true, citaId: "cita-2", pacienteId: "u-nueva", nueva: true });
    expect(f.createUser).toHaveBeenCalledWith(expect.objectContaining({ email: "rosa@t.cl", email_confirm: false, user_metadata: expect.objectContaining({ rol: "paciente" }) }));
    expect(f.update).toHaveBeenCalledWith(expect.objectContaining({ registrado_por: "pro", email: "rosa@t.cl" }));
  });
  it("sin correo usa el dominio reservado, confirma la cuenta y guarda el correo vacío", async () => {
    const f = falsos({ data: { id: "cita-3" }, error: null });
    await agendarCita({ supabase: f.supabase, admin: f.admin, profesionalId: "pro", paciente: { tipo: "nueva", datos: { nombre: "Rosa", email: null, telefono: null, rut: null } }, servicio: "srv", inicio: INICIO });
    const arg = f.createUser.mock.calls[0][0];
    expect(arg.email).toMatch(new RegExp(`@${DOMINIO_SIN_CORREO.replace(/\./g, "\\.")}$`));
    expect(arg.email_confirm).toBe(true);
    expect(f.update).toHaveBeenCalledWith(expect.objectContaining({ email: null }));
  });
  it("si la hora ya no está libre, borra a la paciente recién creada y muestra el mensaje", async () => {
    const f = falsos({ data: null, error: { code: "P0001", message: "Ese horario no está libre en tu agenda" } });
    const r = await agendarCita({ supabase: f.supabase, admin: f.admin, profesionalId: "pro", paciente: { tipo: "nueva", datos: { nombre: "Rosa", email: null, telefono: null, rut: null } }, servicio: "srv", inicio: INICIO });
    expect(r).toEqual({ ok: false, error: "Ese horario no está libre en tu agenda" });
    expect(f.deleteUser).toHaveBeenCalledWith("u-nueva");
  });
  it("si el correo ya tiene cuenta, no agenda y lo dice", async () => {
    const f = falsos({ data: null, error: null }, { data: { user: null }, error: { code: "email_exists", status: 422 } });
    const r = await agendarCita({ supabase: f.supabase, admin: f.admin, profesionalId: "pro", paciente: { tipo: "nueva", datos: { nombre: "Rosa", email: "rosa@t.cl", telefono: null, rut: null } }, servicio: "srv", inicio: INICIO });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("ya tiene una cuenta");
    expect(f.llamadaRpc).not.toHaveBeenCalled();
  });
  it("sin cliente de servidor no puede registrar pacientes nuevas", async () => {
    const f = falsos({ data: null, error: null });
    const r = await agendarCita({ supabase: f.supabase, admin: null, profesionalId: "pro", paciente: { tipo: "nueva", datos: { nombre: "Rosa", email: null, telefono: null, rut: null } }, servicio: "srv", inicio: INICIO });
    expect(r.ok).toBe(false);
  });
  it("no muestra errores internos de la base de datos", async () => {
    const f = falsos({ data: null, error: { code: "42P01", message: 'relation "citas" does not exist' } });
    const r = await agendarCita({ supabase: f.supabase, admin: null, profesionalId: "pro", paciente: { tipo: "existente", id: ID }, servicio: "srv", inicio: INICIO });
    expect(r).toEqual({ ok: false, error: "Ocurrió un error inesperado." });
  });
});
