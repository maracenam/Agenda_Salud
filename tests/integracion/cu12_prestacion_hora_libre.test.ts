/**
 * CU-12 integral: prestación escrita en el momento y hora libre al agendar desde el panel,
 * contra Supabase local real (función agendar_desde_panel, bloques_libres_panel y RLS).
 */
import { beforeAll, describe, expect, it } from "vitest";
import { agendarCita } from "@/lib/agendar";
import { admin, cliente, crearCuenta, lunes, profesionalLista, stackDisponible } from "./apoyo";

const disponible = await stackDisponible();

describe.skipIf(!disponible)("CU-12: prestación personalizada y hora libre", () => {
  let pro: Awaited<ReturnType<typeof profesionalLista>>;
  let otra: Awaited<ReturnType<typeof profesionalLista>>;
  let ana: Awaited<ReturnType<typeof crearCuenta>>;
  let bea: Awaited<ReturnType<typeof crearCuenta>>;
  const l = (h: number, m = 0) => lunes(h, m).iso;
  const agendar = (paciente: string, extra: Partial<Parameters<typeof agendarCita>[0]>) =>
    agendarCita({ supabase: pro.c, admin: null, profesionalId: pro.id, paciente: { tipo: "existente", id: paciente }, servicio: pro.servicio, inicio: l(9), ...extra });
  const retiro = { nombre: "Retiro de implante", duracion: 40, precio: 35000, guardar: false };
  let citaUnica = "";

  beforeAll(async () => {
    pro = await profesionalLista("matroneria", "Marta Matrona");
    otra = await profesionalLista("psicologia", "Olga Psicóloga");
    ana = await crearCuenta({ rol: "paciente", nombre: "Ana Antigua" });
    bea = await crearCuenta({ rol: "paciente", nombre: "Bea Bueno" });
    // Ambas reservaron en línea con la profesional: ya son sus pacientes.
    expect((await ana.c.rpc("reservar_cita", { p_servicio: pro.servicio, p_inicio: l(9) })).error).toBeNull();
    expect((await bea.c.rpc("reservar_cita", { p_servicio: pro.servicio, p_inicio: l(12, 30) })).error).toBeNull();
  });

  it("agenda con una prestación escrita solo para esa cita, sin publicarla", async () => {
    const r = await agendar(ana.id, { servicio: retiro, inicio: l(10) });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    citaUnica = r.citaId;
    const { data: c } = await pro.c.from("citas").select("inicio, fin, servicio:servicios(nombre, precio, duracion_min, activo, para_una_cita)").eq("id", r.citaId).single();
    expect(c?.servicio).toEqual({ nombre: "Retiro de implante", precio: 35000, duracion_min: 40, activo: false, para_una_cita: true });
    expect(Date.parse(c!.fin) - Date.parse(c!.inicio)).toBe(40 * 60_000);
  });

  it("la paciente ve el nombre de la prestación en su cita, pero nadie más la ve ni la puede reservar", async () => {
    const { data: suya } = await ana.c.from("citas").select("servicio:servicios(nombre)").eq("id", citaUnica).single();
    expect(suya?.servicio).toEqual({ nombre: "Retiro de implante" });
    const { data: srvAnon } = await cliente().from("servicios").select("nombre").eq("profesional_id", pro.id);
    expect(srvAnon?.map((s) => s.nombre)).toEqual(["Consulta"]);
    const { data: srvBea } = await bea.c.from("servicios").select("nombre").eq("nombre", "Retiro de implante");
    expect(srvBea).toEqual([]);
    const { data: srvOtra } = await otra.c.from("servicios").select("nombre").eq("nombre", "Retiro de implante");
    expect(srvOtra).toEqual([]);
  });

  it("al cobrarla se propone su precio y llega a Mis ingresos con su nombre", async () => {
    // La cita ya ocurrió
    await admin().from("citas").update({ inicio: new Date(Date.now() - 2 * 3600e3).toISOString(), fin: new Date(Date.now() - 1.3 * 3600e3).toISOString() }).eq("id", citaUnica);
    const { data: c } = await pro.c.from("citas").select("servicio:servicios(precio)").eq("id", citaUnica).single();
    const precio = (c?.servicio as unknown as { precio: number }).precio;
    const p = await pro.c.rpc("registrar_pago", { p_cita: citaUnica, p_medio: "transferencia", p_monto: precio });
    expect(p.error).toBeNull();
    const { data: ingresos } = await pro.c.from("pagos").select("monto, cita:citas(servicio:servicios(nombre))").eq("cita_id", citaUnica).single();
    expect(ingresos).toEqual({ monto: 35000, cita: { servicio: { nombre: "Retiro de implante" } } });
  });

  it("guardada en mis prestaciones queda activa y se puede reservar en línea", async () => {
    const r = await agendar(ana.id, { servicio: { nombre: "Taller de lactancia", duracion: 60, precio: null, guardar: true }, inicio: l(11, 30) });
    expect(r.ok).toBe(true);
    const { data } = await cliente().from("servicios").select("nombre, activo, para_una_cita").eq("profesional_id", pro.id).eq("nombre", "Taller de lactancia").single();
    expect(data).toEqual({ nombre: "Taller de lactancia", activo: true, para_una_cita: false });
  });

  it("no guarda dos prestaciones con el mismo nombre", async () => {
    const r = await agendar(ana.id, { servicio: { ...retiro, nombre: "consulta", guardar: true }, inicio: l(14), horaLibre: true });
    expect(r).toEqual({ ok: false, error: "Ya tienes una prestación con ese nombre. Elígela de la lista" });
  });

  it("calcula horas libres para cualquier duración, solo para la propia profesional", async () => {
    const { fecha } = lunes(9);
    const { data } = await pro.c.rpc("bloques_libres_panel", { p_fecha: fecha, p_duracion: 45 });
    const horas = (data as { inicio: string }[]).map((b) => new Date(b.inicio).toISOString());
    // 09:00 (cita de Ana), 10:00 (retiro movido), 11:30 (taller) y 12:30 (Bea) quedan fuera de los bloques
    expect(horas.length).toBeGreaterThan(0);
    expect(horas).not.toContain(l(9));
    const { data: anon } = await cliente().rpc("bloques_libres_panel", { p_fecha: fecha, p_duracion: 45 });
    expect(anon ?? []).toEqual([]);
    const { data: pac } = await ana.c.rpc("bloques_libres_panel", { p_fecha: fecha, p_duracion: 45 });
    expect(pac).toEqual([]);
  });

  it("agenda en una hora libre fuera del horario", async () => {
    const r = await agendar(bea.id, { inicio: l(19), horaLibre: true });
    expect(r.ok).toBe(true);
  });

  it("sin marcar hora libre, fuera del horario no se puede", async () => {
    const r = await agendar(bea.id, { inicio: l(20) });
    expect(r).toEqual({ ok: false, error: "Ese horario no está libre en tu agenda" });
  });

  it("la hora libre nunca choca con otra cita de la profesional, y no deja la prestación guardada", async () => {
    const r = await agendar(ana.id, { servicio: { ...retiro, nombre: "Prestación fallida" }, inicio: l(19, 15), horaLibre: true });
    expect(r).toEqual({ ok: false, error: "Esa hora choca con otra cita de tu agenda" });
    const { data } = await pro.c.from("servicios").select("id").eq("nombre", "Prestación fallida");
    expect(data).toEqual([]);
  });

  it("tampoco deja dos citas a la vez para la misma paciente", async () => {
    expect((await bea.c.rpc("reservar_cita", { p_servicio: otra.servicio, p_inicio: lunes(10).iso })).error).toBeNull();
    // Bea tiene cita con Olga el lunes 10:00; Marta intenta agendarla a la misma hora fuera de su horario
    const r = await agendar(bea.id, { inicio: l(10, 15), horaLibre: true, servicio: { ...retiro, nombre: "Choque paciente" } });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/choca|paciente ya tiene/);
  });

  it("la cita debe terminar el mismo día", async () => {
    const r = await agendar(bea.id, { inicio: l(23, 45), horaLibre: true });
    expect(r).toEqual({ ok: false, error: "La cita debe terminar el mismo día" });
  });

  it("rechaza datos de prestación fuera de rango en la base de datos", async () => {
    const r = await pro.c.rpc("agendar_desde_panel", { p_paciente: ana.id, p_inicio: l(21), p_nombre: "Algo", p_duracion: 500, p_hora_libre: true });
    expect(r.error?.message).toContain("duración");
    const r2 = await pro.c.rpc("agendar_desde_panel", { p_paciente: ana.id, p_inicio: l(21), p_nombre: " ", p_duracion: 30, p_hora_libre: true });
    expect(r2.error?.message).toContain("nombre");
  });

  it("una paciente no puede usar la función para agendarse", async () => {
    const r = await ana.c.rpc("agendar_desde_panel", { p_paciente: bea.id, p_inicio: l(21), p_nombre: "Algo", p_duracion: 30, p_hora_libre: true });
    expect(r.error?.message).toBe("Solo una profesional puede agendar pacientes");
  });

  it("una paciente ajena no se puede agendar con hora libre", async () => {
    const extraña = await crearCuenta({ rol: "paciente", nombre: "Elena Extraña" });
    const r = await agendar(extraña.id, { inicio: l(21), horaLibre: true });
    expect(r).toEqual({ ok: false, error: "Paciente no encontrada" });
  });

  it("la prestación de una sola cita no se puede activar después", async () => {
    const { data } = await pro.c.from("servicios").select("id").eq("nombre", "Retiro de implante").single();
    const u = await pro.c.from("servicios").update({ activo: true }).eq("id", data!.id);
    expect(u.error?.code).toBe("23514");
  });
});
