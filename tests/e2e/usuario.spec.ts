import { expect, test, type Page } from "@playwright/test";

/**
 * Lo que encontró la prueba "como usuaria" del 5-dic-2026, recorrido en el navegador:
 * 1. Marcar "Publicar" sin prestación ni horario no debe tirar a la basura el resto del perfil.
 * 2. Cancelar una cita pide un segundo toque, en Mis citas y en la agenda del panel.
 * 3. Si la paciente elige hora sin haber ingresado, la hora sigue marcada al volver.
 */
const s = process.env.E2E_SUFIJO ?? "local";
const CLAVE = "Clave-Segura-2026!";

function proximoLunes() {
  const hoy = new Date(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date()) + "T12:00:00Z");
  const dow = hoy.getUTCDay();
  hoy.setUTCDate(hoy.getUTCDate() + ((8 - dow) % 7 || 7) + 7);
  return hoy.toISOString().slice(0, 10);
}

async function registrar(page: Page, datos: { nombre: string; email: string; profesional?: boolean }) {
  await page.context().clearCookies();
  await page.goto(datos.profesional ? "/registro?rol=profesional" : "/registro");
  if (datos.profesional) await page.getByLabel("Tu especialidad").selectOption("matroneria");
  await llenarRegistro(page, datos);
}

async function llenarRegistro(page: Page, datos: { nombre: string; email: string }) {
  await page.getByLabel("Nombre completo").fill(datos.nombre);
  await page.getByLabel("Correo").fill(datos.email);
  await page.getByLabel("Contraseña").fill(CLAVE);
  await page.getByText("Acepto que mis datos").click();
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/registro"));
}

async function ingresar(page: Page, email: string) {
  await page.context().clearCookies();
  await page.goto("/ingresar");
  await page.getByLabel("Correo").fill(email);
  await page.getByLabel("Contraseña").fill(CLAVE);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/ingresar"));
}

test.describe.configure({ mode: "serial" });

test("como usuarias: perfil, reserva sin sesión y cancelar con confirmación", async ({ page }, info) => {
  const sufijo = `${s}-${info.project.name}`;
  const pro = { nombre: `Rocío Usuaria ${sufijo}`, email: `rocio-${sufijo}@prueba.test`, profesional: true };
  const pac = { nombre: `Inés Usuaria ${sufijo}`, email: `ines-${sufijo}@prueba.test` };
  const lunes = proximoLunes();

  // 1. Publicar sin requisitos: avisa, pero lo escrito queda guardado.
  await registrar(page, pro);
  await page.getByLabel("Título").fill("Matrona, Universidad de Chile");
  await page.getByLabel("Presentación").fill("Acompaño embarazos y anticoncepción.");
  await page.getByText("Publicar mi página").click();
  await page.getByRole("button", { name: "Guardar perfil" }).click();
  await expect(page.getByText(/Guardamos tu perfil, pero aún no está publicado/)).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Título")).toHaveValue("Matrona, Universidad de Chile");
  await expect(page.getByLabel("Presentación")).toHaveValue("Acompaño embarazos y anticoncepción.");
  await expect(page.locator("input[name=publicado]")).not.toBeChecked();

  // Con prestación y horario sí se publica.
  await page.goto("/panel/servicios");
  await page.locator("form button", { hasText: "Control prenatal" }).click();
  await expect(page.getByText("Prestación guardada.")).toBeVisible();
  await page.goto("/panel/horarios");
  await page.getByRole("button", { name: "Agregar franja" }).click();
  await page.getByRole("button", { name: "Lunes a viernes" }).click();
  await page.getByRole("button", { name: "Copiar", exact: true }).click();
  await page.getByRole("button", { name: "Guardar horarios" }).click();
  await expect(page.getByText("Horarios guardados.")).toBeVisible();
  await page.goto("/panel/perfil");
  await page.getByText("Publicar mi página").click();
  await page.getByRole("button", { name: "Guardar perfil" }).click();
  await expect(page.getByText("Tu página está publicada")).toBeVisible();
  const urlPublica = await page.getByRole("link", { name: "Abrir mi página pública" }).getAttribute("href");

  // 2. La paciente elige hora sin sesión, crea su cuenta y la hora sigue marcada.
  await page.context().clearCookies();
  await page.goto(urlPublica!);
  await page.getByRole("link", { name: "Control prenatal" }).click();
  await page.waitForURL(/\/reservar\?/);
  await page.goto(`${page.url()}&fecha=${lunes}`);
  await page.getByText("09:45", { exact: true }).click();
  await page.getByRole("button", { name: "Confirmar reserva" }).click();
  await page.waitForURL(/\/ingresar/);
  await page.getByRole("link", { name: "Crea tu cuenta" }).click();
  await llenarRegistro(page, pac);
  await expect(page).toHaveURL(/\/reservar/);
  await expect(page.getByRole("radio", { name: "09:45" })).toBeChecked();
  await page.getByRole("button", { name: "Confirmar reserva" }).click();
  await expect(page.getByText("Tu hora quedó reservada")).toBeVisible();

  // 3. Cancelar pide confirmación: un toque solo abre la pregunta.
  await page.getByText("Cancelar", { exact: true }).click();
  const confirmar = page.getByRole("button", { name: "Sí, cancelar la hora" });
  await expect(confirmar).toBeVisible();
  await expect(page.getByText("¿Cancelar esta hora?")).toBeVisible();
  const ancho = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(ancho).toBeLessThanOrEqual(0);
  await page.reload();
  await expect(page.getByText("Tu próxima hora")).toBeVisible();

  // En la agenda de la profesional también.
  await ingresar(page, pro.email);
  await page.goto(`/panel?fecha=${lunes}`);
  await page.getByRole("link", { name: new RegExp(pac.nombre) }).first().click();
  await page.getByText("Cancelar", { exact: true }).click();
  await expect(page.getByText("¿Cancelar esta hora?")).toBeVisible();
  await page.getByRole("button", { name: "Sí, cancelar la hora" }).click();
  await expect(page.getByText(/cancelada/i).first()).toBeVisible();
});
