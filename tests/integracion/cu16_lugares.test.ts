/**
 * CU-16 integral: agendas por lugar de atención contra Supabase local real (RLS, funciones,
 * restricciones y las mismas consultas que usan las páginas).
 */
import { beforeAll, describe, expect, it } from "vitest";
import { agendarCita } from "@/lib/agendar";
import { correos, SELECT_CITA, type CitaAviso } from "@/lib/email";
import { ingresosPorLugar } from "@/lib/lugares";
import { validarSemana } from "@/lib/semana";
import { admin, cliente, crearCuenta, lunes, profesionalLista, stackDisponible } from "./apoyo";

const disponible = await stackDisponible();

describe.skipIf(!disponible)("CU-16: agendas por lugar de atención", () => {
  let pro: Awaited<ReturnType<typeof profesionalLista>>;
  let ana: Awaited<ReturnType<typeof crearCuenta>>;
  let norte = "";
  let sur = "";
  let citaAna = "";
  const l = (h: number, m = 0) => lunes(h, m);
  const miercoles = () => {
    const d = new Date(`${l(9).fecha}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 2);
    return d.toISOString().slice(0, 10);
  };

  beforeAll(async () => {
    pro = await profesionalLista("matroneria", "Marta Dos Lugares");
    ana = await crearCuenta({ rol: "paciente", nombre: "Ana Viajera" });
    const { data: inicial } = await pro.c.from("lugares").select("id").eq("profesional_id", pro.id).single();
    norte = inicial!.id;
    await pro.c.from("lugares").update({ nombre: "Centro Médico Norte", direccion: "Av. Norte 100", comuna: "Recoleta" }).eq("id", norte);
    const nuevo = await pro.c
      .from("lugares")
      .insert({ profesional_id: pro.id, nombre: "Consulta Sur", direccion: "Gran Avenida 5000", comuna: "San Miguel", indicaciones: "Piso 2" })
      .select("id")
      .single();
    expect(nuevo.error).toBeNull();
    sur = nuevo.data!.id;
    // Lunes mañana en el norte, lunes tarde y miércoles en el sur
    const v = validarSemana(
      [
        { dia: 1, inicio: 9 * 60, fin: 13 * 60, lugar: norte },
        { dia: 1, inicio: 15 * 60, fin: 17 * 60, lugar: sur },
        { dia: 3, inicio: 10 * 60, fin: 12 * 60, lugar: sur },
      ],
      [norte, sur],
    );
    if ("error" in v) throw new Error(v.error);
    const g = await pro.c.rpc("guardar_semana", { p_franjas: v.filas });
    expect(g.error).toBeNull();
  });

  it("la página pública carga sus lugares y franjas con lugar (sin sesión)", async () => {
    const { data } = await cliente()
      .from("profesionales")
      .select("id, horarios(dia_semana, hora_inicio, hora_fin, lugar_id), lugares(id, nombre, direccion, comuna, indicaciones, color, activo, creado_en)")
      .eq("id", pro.id)
      .single();
    expect(data?.lugares.map((x) => x.nombre).sort()).toEqual(["Centro Médico Norte", "Consulta Sur"]);
    expect(data?.horarios.filter((h) => h.lugar_id === sur)).toHaveLength(2);
  });

  it("las horas libres se filtran por lugar y dicen dónde son", async () => {
    const anon = cliente();
    const todas = await anon.rpc("horas_disponibles", { p_servicio: pro.servicio, p_fecha: l(9).fecha });
    expect(todas.data).toHaveLength(12);
    const enSur = await anon.rpc("horas_disponibles", { p_servicio: pro.servicio, p_fecha: l(9).fecha, p_lugar: sur });
    expect(enSur.data).toHaveLength(4);
    expect(new Set(enSur.data!.map((h: { lugar_id: string }) => h.lugar_id))).toEqual(new Set([sur]));
    const miercolesNorte = await anon.rpc("horas_disponibles", { p_servicio: pro.servicio, p_fecha: miercoles(), p_lugar: norte });
    expect(miercolesNorte.data).toEqual([]);
  });

  it("la paciente reserva en el sur y ve el lugar en Mis citas", async () => {
    const r = await ana.c.rpc("reservar_cita", { p_servicio: pro.servicio, p_inicio: l(15).iso });
    expect(r.error).toBeNull();
    citaAna = r.data.id;
    const { data } = await ana.c
      .from("citas")
      .select("id, lugar:lugares(nombre, direccion, comuna, indicaciones)")
      .eq("id", citaAna)
      .single();
    expect(data?.lugar).toEqual({ nombre: "Consulta Sur", direccion: "Gran Avenida 5000", comuna: "San Miguel", indicaciones: "Piso 2" });
  });

  it("el correo de confirmación lleva la dirección del lugar de la cita", async () => {
    const { data } = await admin().from("citas").select(SELECT_CITA).eq("id", citaAna).single();
    const mails = correos(data as unknown as CitaAviso, "confirmacion");
    expect(mails.length).toBeGreaterThan(0);
    for (const m of mails) expect(m.html).toContain("Consulta Sur, Gran Avenida 5000, San Miguel. Piso 2");
  });

  it("la agenda del panel muestra el lugar y filtra por lugar", async () => {
    const r = await agendarCita({
      supabase: pro.c,
      admin: null,
      profesionalId: pro.id,
      paciente: { tipo: "existente", id: ana.id },
      servicio: pro.servicio,
      inicio: l(9).iso,
      lugar: norte,
    });
    expect(r.ok).toBe(true);
    const sel = "id, lugar:lugares(id, nombre, direccion, comuna, color)";
    const { data: todas } = await pro.c.from("citas").select(sel).eq("profesional_id", pro.id);
    expect(todas?.map((c) => (c.lugar as unknown as { nombre: string }).nombre).sort()).toEqual(["Centro Médico Norte", "Consulta Sur"]);
    const { data: soloSur } = await pro.c.from("citas").select(sel).eq("profesional_id", pro.id).eq("lugar_id", sur);
    expect(soloSur?.map((c) => c.id)).toEqual([citaAna]);
  });

  it("agendar una hora del horario en el lugar equivocado no se permite", async () => {
    const r = await agendarCita({
      supabase: pro.c,
      admin: null,
      profesionalId: pro.id,
      paciente: { tipo: "existente", id: ana.id },
      servicio: pro.servicio,
      inicio: l(10).iso,
      lugar: sur,
    });
    expect(r).toMatchObject({ ok: false, error: "Esa hora es de otro lugar de atención" });
  });

  it("una hora libre fuera del horario queda en el lugar elegido y no pisa citas de otro lugar", async () => {
    const r = await agendarCita({
      supabase: pro.c,
      admin: null,
      profesionalId: pro.id,
      paciente: { tipo: "existente", id: ana.id },
      servicio: pro.servicio,
      inicio: l(19).iso,
      horaLibre: true,
      lugar: sur,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const { data } = await pro.c.from("citas").select("lugar_id").eq("id", r.citaId).single();
    expect(data?.lugar_id).toBe(sur);
    const choque = await agendarCita({
      supabase: pro.c,
      admin: null,
      profesionalId: pro.id,
      paciente: { tipo: "existente", id: ana.id },
      servicio: pro.servicio,
      inicio: l(9).iso,
      horaLibre: true,
      lugar: sur,
    });
    expect(choque).toMatchObject({ ok: false, error: "Esa hora choca con otra cita de tu agenda" });
  });

  it("Mis ingresos separa lo cobrado por lugar", async () => {
    // Las dos citas del lunes ya ocurrieron (se mueven al pasado sin cambiar su lugar)
    const pasado = (h: number) => new Date(Date.now() - h * 3600e3).toISOString();
    await admin().from("citas").update({ inicio: pasado(30), fin: pasado(29.5) }).eq("id", citaAna);
    const { data: otra } = await pro.c.from("citas").select("id").eq("lugar_id", norte).single();
    await admin().from("citas").update({ inicio: pasado(28), fin: pasado(27.5) }).eq("id", otra!.id);
    expect((await pro.c.rpc("registrar_pago", { p_cita: citaAna, p_medio: "efectivo", p_monto: 25000 })).error).toBeNull();
    expect((await pro.c.rpc("registrar_pago", { p_cita: otra!.id, p_medio: "transferencia", p_monto: 30000 })).error).toBeNull();
    const { data } = await pro.c.from("pagos").select("monto, cita:citas(servicio:servicios(nombre), lugar:lugares(id, nombre))").eq("profesional_id", pro.id);
    expect(ingresosPorLugar(data as unknown as Parameters<typeof ingresosPorLugar>[0])).toEqual([
      { id: norte, nombre: "Centro Médico Norte", monto: 30000, cantidad: 1 },
      { id: sur, nombre: "Consulta Sur", monto: 25000, cantidad: 1 },
    ]);
  });

  it("el buscador encuentra a la profesional por la comuna de cualquiera de sus lugares", async () => {
    const { data } = await cliente()
      .from("profesionales")
      .select("id, lugares!inner(comuna)")
      .eq("publicado", true)
      .ilike("lugares.comuna", "%san miguel%");
    expect(data?.map((p) => p.id)).toContain(pro.id);
  });

  it("archivar: primero hay que mover sus franjas; archivado deja de publicarse pero la paciente aún ve su cita", async () => {
    const r1 = await pro.c.from("lugares").update({ activo: false }).eq("id", sur);
    expect(r1.error?.message).toMatch(/franjas en tu semana tipo/);
    const v = validarSemana([{ dia: 1, inicio: 9 * 60, fin: 13 * 60, lugar: norte }], [norte, sur]);
    if ("error" in v) throw new Error(v.error);
    expect((await pro.c.rpc("guardar_semana", { p_franjas: v.filas })).error).toBeNull();
    // La hora libre de las 19:00 sigue pendiente en el sur
    const r2 = await pro.c.from("lugares").update({ activo: false }).eq("id", sur);
    expect(r2.error?.message).toMatch(/1 cita próxima/);
    await admin().from("citas").update({ estado: "cancelada" }).eq("lugar_id", sur).eq("estado", "confirmada");
    expect((await pro.c.from("lugares").update({ activo: false }).eq("id", sur)).error).toBeNull();
    const { data: publicos } = await cliente().from("lugares").select("id").eq("profesional_id", pro.id);
    expect(publicos?.map((x) => x.id)).toEqual([norte]);
    const { data: deAna } = await ana.c.from("citas").select("lugar:lugares(nombre)").eq("id", citaAna).single();
    expect(deAna?.lugar).toEqual({ nombre: "Consulta Sur" });
  });
});
