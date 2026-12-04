import { expect, test, type Page } from "@playwright/test";

/**
 * CU-12 en el navegador: al agendar desde el panel, la profesional escribe una prestación
 * solo para esa cita y elige una hora fuera de su horario. Si la hora choca, no deja agendar.
 */
const s = process.env.E2E_SUFIJO ?? "local";
const CLAVE = "Clave-Segura-2026!";
const CAPTURAS = process.env.E2E_CAPTURAS;

function proximoLunes() {
  const hoy = new Date(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date()) + "T12:00:00Z");
  const dow = hoy.getUTCDay();
  hoy.setUTCDate(hoy.getUTCDate() + ((8 - dow) % 7 || 7) + 7);
  return hoy.toISOString().slice(0, 10);
}

async function profesionalConHorario(page: Page, email: string) {
  await page.context().clearCookies();
  await page.goto("/registro?rol=profesional");
  await page.getByLabel("Tu especialidad").selectOption("matroneria");
  await page.getByLabel("Nombre completo").fill(`Marta Matrona ${s}`);
  await page.getByLabel("Correo").fill(email);
  await page.getByLabel("Contraseña").fill(CLAVE);
  await page.getByText("Acepto que mis datos").click();
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await page.waitForURL(/\/panel\/perfil/);
  await page.goto("/panel/servicios");
  await page.locator("form button", { hasText: /Control|Consulta|Atención/ }).first().click();
  await expect(page.getByText("Prestación guardada.")).toBeVisible();
  await page.goto("/panel/horarios");
  await page.getByRole("button", { name: "Agregar franja" }).click();
  await page.getByRole("button", { name: "Lunes a viernes" }).click();
  await page.getByRole("button", { name: "Copiar", exact: true }).click();
  await page.getByRole("button", { name: "Guardar horarios" }).click();
  await expect(page.getByText("Horarios guardados.")).toBeVisible();
}

async function captura(page: Page, nombre: string, proyecto: string) {
  if (!CAPTURAS) return;
  await page.screenshot({ path: `${CAPTURAS}/${nombre}-${proyecto === "celular" ? "390" : "1440"}.png`, fullPage: true });
}

test("agenda con otra prestación y otra hora fuera del horario, y no deja chocar", async ({ page }, info) => {
  const sufijo = `${s}-${info.project.name}`;
  const paciente = `Rosa Libre ${sufijo}`;
  await profesionalConHorario(page, `libre-${sufijo}@prueba.test`);
  const lunes = proximoLunes();

  await page.goto(`/panel/citas/nueva?paciente=nueva&fecha=${lunes}`);
  await page.getByRole("link", { name: "Otra prestación" }).click();
  await expect(page).toHaveURL(/servicio=otra/);
  await page.getByLabel("Nombre", { exact: true }).fill("Retiro de implante");
  await page.getByLabel("Duración").selectOption("60");
  await expect(page).toHaveURL(/duracion=60/);
  await page.getByLabel(/^Precio/).fill("40.000");

  await page.getByText("Otra hora", { exact: true }).click();
  await page.getByLabel("Hora de inicio").fill("19:00");
  await expect(page.getByText("Queda fuera de tu horario de este día")).toBeVisible();
  await expect(page.getByText("Termina a las 20:00")).toBeVisible();
  await page.getByLabel("Nombre completo").fill(paciente);
  await captura(page, "nueva-cita-otra", info.project.name);
  await page.getByRole("button", { name: "Agendar cita" }).click();

  await expect(page).toHaveURL(/\/panel\?fecha=.*&cita=/);
  await expect(page.getByText("Cita agendada")).toBeVisible();
  const elegida = page.getByRole("region", { name: "Cita elegida" });
  await expect(elegida).toContainText(paciente);
  await expect(elegida).toContainText("Retiro de implante");

  // No queda en Prestaciones
  await page.goto("/panel/servicios");
  await expect(page.getByText("Retiro de implante")).toHaveCount(0);

  // Una segunda hora que choca no se puede agendar
  await page.goto("/panel/pacientes");
  await page.getByRole("link", { name: paciente }).click();
  await page.getByRole("link", { name: "Agendar cita" }).click();
  await page.waitForURL(/\/panel\/citas\/nueva/);
  const u = new URL(page.url());
  u.searchParams.set("fecha", lunes);
  await page.goto(u.toString());
  await page.getByText("Otra hora", { exact: true }).click();
  await page.getByLabel("Hora de inicio").fill("19:30");
  await expect(page.getByText("Choca con otra cita de 19:00 a 20:00")).toBeVisible();
  await captura(page, "nueva-cita-choque", info.project.name);
  await page.getByRole("button", { name: "Agendar cita" }).click();
  await expect(page.getByText("Cita agendada")).toHaveCount(0);
  await expect(page).toHaveURL(/\/panel\/citas\/nueva/);
});

test("la prestación personalizada no desborda la pantalla en el celular", async ({ page }, info) => {
  test.skip(info.project.name !== "celular", "solo en celular");
  await profesionalConHorario(page, `movil-libre-${s}@prueba.test`);
  await page.goto(`/panel/citas/nueva?paciente=nueva&servicio=otra&duracion=45&fecha=${proximoLunes()}`);
  await expect(page.getByLabel("Nombre", { exact: true })).toBeVisible();
  await page.getByText("Otra hora", { exact: true }).click();
  await expect(page.getByLabel("Hora de inicio")).toBeVisible();
  const ancho = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(ancho).toBeLessThanOrEqual(0);
});

test("si algo falla al agendar no se borra lo que ya escribió", async ({ page }, info) => {
  const sufijo = `${s}-${info.project.name}`;
  const correoPro = `conserva-${sufijo}@prueba.test`;
  await profesionalConHorario(page, correoPro);
  await page.goto(`/panel/citas/nueva?paciente=nueva&servicio=otra&duracion=45&fecha=${proximoLunes()}`);
  await page.getByLabel("Nombre", { exact: true }).fill("Visita a domicilio");
  await page.getByLabel(/^Precio/).fill("30.000");
  await page.getByText("Otra hora", { exact: true }).click();
  await page.getByLabel("Hora de inicio").fill("18:30");
  await page.getByLabel("Nombre completo").fill("Rosa Conserva");
  await page.getByLabel(/^Teléfono/).fill("+56 9 8765 4321");

  // El RUT mal escrito se avisa junto al campo, sin enviar
  await page.getByLabel(/^RUT/).fill("12.345.678-9");
  await page.getByLabel(/^RUT/).blur();
  await expect(page.getByText("El RUT no es válido. Revisa el dígito verificador.")).toBeVisible();
  await page.getByRole("button", { name: "Agendar cita" }).click();
  await expect(page.getByLabel(/^RUT/)).toBeFocused();
  await page.getByLabel(/^RUT/).fill("12.345.678-5");
  await expect(page.getByText("El RUT no es válido")).toHaveCount(0);

  // Un error que solo detecta el servidor (correo con cuenta) tampoco borra nada
  await page.getByLabel(/^Correo/).fill(correoPro);
  await page.getByRole("button", { name: "Agendar cita" }).click();
  await expect(page.getByRole("alert").first()).toContainText("Ese correo ya tiene una cuenta");
  await expect(page.getByLabel("Nombre completo")).toHaveValue("Rosa Conserva");
  await expect(page.getByLabel(/^Teléfono/)).toHaveValue("+56 9 8765 4321");
  await expect(page.getByLabel(/^RUT/)).toHaveValue("12.345.678-5");
  await expect(page.getByLabel("Nombre", { exact: true })).toHaveValue("Visita a domicilio");
  await expect(page.getByLabel(/^Precio/)).toHaveValue("30.000");
  await expect(page.getByLabel("Hora de inicio")).toHaveValue("18:30");
  await captura(page, "error-conserva-datos", info.project.name);

  // Corrige el correo y agenda
  await page.getByLabel(/^Correo/).fill(`rosa-conserva-${sufijo}@prueba.test`);
  await page.getByRole("button", { name: "Agendar cita" }).click();
  await expect(page).toHaveURL(/\/panel\?fecha=.*&cita=/);
  await expect(page.getByRole("region", { name: "Cita elegida" })).toContainText("Visita a domicilio");
});
