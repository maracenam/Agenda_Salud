/**
 * CU-12 integral: la profesional agenda a sus pacientes desde el panel, contra Supabase
 * local real (Auth admin + API REST + función agendar_paciente + RLS).
 */
import { beforeAll, describe, expect, it } from "vitest";
import { agendarCita, DOMINIO_SIN_CORREO } from "@/lib/agendar";
import { admin, cliente, crearCuenta, lunes, profesionalLista, stackDisponible, sufijo } from "./apoyo";

const disponible = await stackDisponible();

describe.skipIf(!disponible)("CU-12: la profesional agenda a sus pacientes", () => {
  let pro: Awaited<ReturnType<typeof profesionalLista>>;
  let otra: Awaited<ReturnType<typeof profesionalLista>>;
  let ana: Awaited<ReturnType<typeof crearCuenta>>;
  let extraña: Awaited<ReturnType<typeof crearCuenta>>;
  const l9 = lunes(9).iso;
  const l = (h: number, m = 0) => lunes(h, m).iso;
  const correoNueva = `rosa-${sufijo()}@prueba.test`;
  let rosaId = "";

  beforeAll(async () => {
    pro = await profesionalLista("matroneria", "Marta Matrona");
    otra = await profesionalLista("psicologia", "Olga Psicóloga");
    ana = await crearCuenta({ rol: "paciente", nombre: "Ana Antigua" });
    extraña = await crearCuenta({ rol: "paciente", nombre: "Elena Extraña", telefono: "+56 9 0000 0000" });
    // Ana ya reservó en línea con la profesional
    const r = await ana.c.rpc("reservar_cita", { p_servicio: pro.servicio, p_inicio: l9 });
    expect(r.error).toBeNull();
  });

  it("agenda a una paciente que ya atiende, y la paciente la ve en Mis citas", async () => {
    const r = await agendarCita({ supabase: pro.c, admin: null, profesionalId: pro.id, paciente: { tipo: "existente", id: ana.id }, servicio: pro.servicio, inicio: l(10), motivo: "Control" });
    expect(r.ok).toBe(true);
    const { data } = await ana.c.from("citas").select("inicio, estado, motivo").eq("paciente_id", ana.id).order("inicio");
    expect(data?.map((c) => c.estado)).toEqual(["confirmada", "confirmada"]);
    expect(data?.[1].motivo).toBe("Control");
  });

  it("registra a una paciente nueva con correo y le agenda la hora", async () => {
    const r = await agendarCita({
      supabase: pro.c,
      admin: admin(),
      profesionalId: pro.id,
      paciente: { tipo: "nueva", datos: { nombre: "Rosa Nueva", email: correoNueva, telefono: "+56 9 1111 2222", rut: "12.345.678-5" } },
      servicio: pro.servicio,
      inicio: l(10, 30),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    rosaId = r.pacienteId;
    // La profesional ve sus datos (RLS) y la cita en su agenda
    const { data: p } = await pro.c.from("perfiles").select("nombre, email, telefono, rut, rol, registrado_por").eq("id", rosaId).single();
    expect(p).toEqual({ nombre: "Rosa Nueva", email: correoNueva, telefono: "+56 9 1111 2222", rut: "12.345.678-5", rol: "paciente", registrado_por: pro.id });
    const { data: c } = await pro.c.from("citas").select("paciente_id").eq("id", r.citaId).single();
    expect(c?.paciente_id).toBe(rosaId);
  });

  it("la paciente nueva crea su cuenta después con el mismo correo y ve su hora", async () => {
    const c = cliente();
    const { data, error } = await c.auth.signUp({ email: correoNueva, password: "clave-segura-123", options: { data: { rol: "paciente", nombre: "Rosa Nueva" } } });
    expect(error).toBeNull();
    expect(data.user?.id).toBe(rosaId);
    const { data: citas } = await c.from("citas").select("inicio").eq("paciente_id", rosaId);
    expect(citas).toHaveLength(1);
  });

  it("registra a una paciente sin correo: no recibe emails ni puede ingresar", async () => {
    const r = await agendarCita({ supabase: pro.c, admin: admin(), profesionalId: pro.id, paciente: { tipo: "nueva", datos: { nombre: "Sara Sin Correo", email: null, telefono: null, rut: null } }, servicio: pro.servicio, inicio: l(11) });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const { data: p } = await pro.c.from("perfiles").select("email").eq("id", r.pacienteId).single();
    expect(p?.email).toBeNull();
    const { data: u } = await admin().auth.admin.getUserById(r.pacienteId);
    expect(u.user?.email?.endsWith(`@${DOMINIO_SIN_CORREO}`)).toBe(true);
  });

  it("si la hora está tomada no deja una cuenta suelta", async () => {
    const email = `tarde-${sufijo()}@prueba.test`;
    const r = await agendarCita({ supabase: pro.c, admin: admin(), profesionalId: pro.id, paciente: { tipo: "nueva", datos: { nombre: "Tere Tarde", email, telefono: null, rut: null } }, servicio: pro.servicio, inicio: l9 });
    expect(r).toEqual({ ok: false, error: "Ese horario no está libre en tu agenda" });
    const { data } = await admin().from("perfiles").select("id").eq("email", email);
    expect(data).toEqual([]);
  });

  it("un correo con cuenta no se registra de nuevo ni revela sus datos", async () => {
    const r = await agendarCita({ supabase: pro.c, admin: admin(), profesionalId: pro.id, paciente: { tipo: "nueva", datos: { nombre: "Otra", email: extraña.email, telefono: null, rut: null } }, servicio: pro.servicio, inicio: l(11, 30) });
    expect(r.ok).toBe(false);
    const { data } = await pro.c.from("perfiles").select("telefono").eq("id", extraña.id);
    expect(data).toEqual([]);
  });

  it("no puede agendar a quien no es su paciente, aunque sepa su id", async () => {
    const r = await agendarCita({ supabase: pro.c, admin: null, profesionalId: pro.id, paciente: { tipo: "existente", id: extraña.id }, servicio: pro.servicio, inicio: l(12) });
    expect(r).toEqual({ ok: false, error: "Paciente no encontrada" });
  });

  it("otra profesional no ve ni agenda a las pacientes registradas por la primera", async () => {
    const { data } = await otra.c.from("perfiles").select("id").eq("id", rosaId);
    expect(data).toEqual([]);
    const r = await agendarCita({ supabase: otra.c, admin: null, profesionalId: otra.id, paciente: { tipo: "existente", id: rosaId }, servicio: otra.servicio, inicio: l(12) });
    expect(r).toEqual({ ok: false, error: "Paciente no encontrada" });
  });

  it("una paciente no puede usar la función para agendarse con otra persona", async () => {
    const r = await ana.c.rpc("agendar_paciente", { p_paciente: ana.id, p_servicio: pro.servicio, p_inicio: l(12) });
    expect(r.error?.message).toBe("Solo una profesional puede agendar pacientes");
  });

  it("la profesional no puede marcarse como registradora de otra persona por la API", async () => {
    const r = await pro.c.from("perfiles").update({ registrado_por: pro.id }).eq("id", extraña.id);
    expect(r.error?.code).toBe("42501");
  });

  it("la reserva en línea ve el bloque ocupado por la cita agendada", async () => {
    const { data } = await cliente().rpc("bloques_disponibles", { p_servicio: pro.servicio, p_fecha: lunes(9).fecha });
    const inicios = (data as { inicio: string }[]).map((b) => new Date(b.inicio).toISOString());
    expect(inicios).not.toContain(l(10));
    expect(inicios).not.toContain(l(10, 30));
    expect(inicios).toContain(l(12));
  });
});
