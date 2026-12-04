import { expect, test, type Page } from "@playwright/test";

/**
 * CU-12 en el navegador: la profesional agenda desde su panel a una paciente nueva y
 * después, desde la ficha, a la misma paciente otra vez. Corre en escritorio y en celular.
 */
const s = process.env.E2E_SUFIJO ?? "local";
const CLAVE = "Clave-Segura-2026!";

function proximoLunes() {
  const hoy = new Date(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date()) + "T12:00:00Z");
  const dow = hoy.getUTCDay();
  hoy.setUTCDate(hoy.getUTCDate() + ((8 - dow) % 7 || 7) + 7);
  return hoy.toISOString().slice(0, 10);
}

/** Lleva la página actual al próximo lunes (reemplaza ?fecha= si ya estaba). */
async function irAlLunes(page: Page) {
  const u = new URL(page.url());
  u.searchParams.set("fecha", proximoLunes());
  await page.goto(u.toString());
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
  // Lunes de 09:00 a 13:00 con la hora exacta, copiado de lunes a viernes, y guardar.
  await page.getByRole("button", { name: "Agregar franja" }).click();
  await page.getByRole("button", { name: "Lunes a viernes" }).click();
  await page.getByRole("button", { name: "Copiar", exact: true }).click();
  await page.getByRole("button", { name: "Guardar horarios" }).click();
  await expect(page.getByText("Horarios guardados.")).toBeVisible();
}

test("la profesional agenda a una paciente nueva y luego la vuelve a agendar desde su ficha", async ({ page }, info) => {
  const sufijo = `${s}-${info.project.name}`;
  const paciente = `Rosa Registrada ${sufijo}`;
  await profesionalConHorario(page, `marta-${sufijo}@prueba.test`);

  // Sin publicar su página, igual puede agendar a sus pacientes.
  await page.goto("/panel");
  await page.getByRole("link", { name: "Nueva cita" }).click();
  await expect(page.getByRole("heading", { name: "Nueva cita" })).toBeVisible();
  await expect(page.getByText("Aún no tienes pacientes")).toBeVisible();
  await page.getByRole("link", { name: "Paciente nueva" }).click();
  await expect(page).toHaveURL(/paciente=nueva/);

  // Con una sola prestación queda elegida; vamos al lunes y elegimos la primera hora.
  await irAlLunes(page);
  await page.locator("label:has(input[name=inicio])").first().click();

  // Un RUT inválido se rechaza sin agendar
  await page.getByLabel("Nombre completo").fill(paciente);
  await page.getByLabel(/^RUT/).fill("12.345.678-9");
  await page.getByRole("button", { name: "Agendar cita" }).click();
  await expect(page.getByText("El RUT no es válido")).toBeVisible();
  await expect(page).toHaveURL(/paciente=nueva/);

  await page.locator("label:has(input[name=inicio])").first().click();
  await page.getByLabel("Nombre completo").fill(paciente);
  await page.getByLabel(/^Correo/).fill(`rosa-${sufijo}@prueba.test`);
  await page.getByLabel(/^Teléfono/).fill("+56 9 1234 5678");
  await page.getByLabel(/^RUT/).fill("12.345.678-5");
  await page.getByLabel(/Motivo/).fill("Primer control");
  await page.getByRole("button", { name: "Agendar cita" }).click();

  await expect(page).toHaveURL(/\/panel\?fecha=.*&cita=/);
  await expect(page.getByText("Cita agendada")).toBeVisible();
  await expect(page.getByRole("region", { name: "Cita elegida" })).toContainText(paciente);
  await expect(page.getByRole("region", { name: "Cita elegida" })).toContainText("Primer control");

  // Aparece en Pacientes y desde su ficha se agenda otra hora
  await page.goto("/panel/pacientes");
  await page.getByRole("link", { name: paciente }).click();
  await expect(page.getByRole("heading", { name: paciente })).toBeVisible();
  await page.getByRole("link", { name: "Agendar cita" }).click();
  await expect(page.getByRole("region", { name: "Paciente" })).toContainText(paciente);
  await irAlLunes(page);
  const horas = page.locator("label:has(input[name=inicio])");
  await expect(horas.first()).toBeVisible();
  await horas.nth(1).click();
  await page.getByRole("button", { name: "Agendar cita" }).click();
  await expect(page.getByText("Cita agendada")).toBeVisible();
  await page.goto(`/panel?fecha=${proximoLunes()}&vista=dia`);
  await expect(page.locator(".bloque-cita", { hasText: paciente.split(" ")[0] })).toHaveCount(2);
});

test("la página de nueva cita no se desborda en el celular", async ({ page }, info) => {
  test.skip(info.project.name !== "celular", "solo en celular");
  await profesionalConHorario(page, `movil-${s}@prueba.test`);
  await page.goto(`/panel/citas/nueva?paciente=nueva&fecha=${proximoLunes()}`);
  await expect(page.getByLabel("Nombre completo")).toBeVisible();
  const ancho = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(ancho).toBeLessThanOrEqual(0);
});
