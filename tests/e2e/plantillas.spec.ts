import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * CU-16 en el navegador: la matrona elige una plantilla lista, le agrega un campo propio,
 * quita otro y lo ve reflejado en la ficha de su paciente sin perder lo ya escrito.
 * Corre en escritorio y en celular.
 */
const s = process.env.E2E_SUFIJO ?? "local";
const CLAVE = "Clave-Segura-2026!";

function proximoLunes() {
  const hoy = new Date(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date()) + "T12:00:00Z");
  const dow = hoy.getUTCDay();
  hoy.setUTCDate(hoy.getUTCDate() + ((8 - dow) % 7 || 7) + 7);
  return hoy.toISOString().slice(0, 10);
}

async function matronaConPaciente(page: Page, sufijo: string, paciente: string) {
  await page.context().clearCookies();
  await page.goto("/registro?rol=profesional");
  await page.getByLabel("Tu especialidad").selectOption("matroneria");
  await page.getByLabel("Nombre completo").fill(`Pía Plantilla ${sufijo}`);
  await page.getByLabel("Correo").fill(`pia-${sufijo}@prueba.test`);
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
  await page.goto(`/panel/citas/nueva?paciente=nueva&fecha=${proximoLunes()}`);
  await page.locator("label:has(input[name=inicio])").first().click();
  await page.getByLabel("Nombre completo").fill(paciente);
  await page.getByRole("button", { name: "Agendar cita" }).click();
  await expect(page.getByText("Cita agendada")).toBeVisible();
}

test("la matrona personaliza su plantilla y la ficha cambia sin perder datos", async ({ page }, info) => {
  const sufijo = `${s}-${info.project.name}`;
  const paciente = `Clara Campos ${sufijo}`;
  await matronaConPaciente(page, sufijo, paciente);

  // Ficha con la plantilla predeterminada: se escribe el último PAP
  await page.goto("/panel/pacientes");
  await page.getByRole("link", { name: paciente }).click();
  const ficha = page.locator("form", { has: page.getByRole("button", { name: "Guardar ficha" }) });
  await expect(ficha.getByText("Plantilla:")).toContainText("Matronería");
  await ficha.getByLabel("Último PAP").fill("2025-03-10");
  await ficha.getByLabel("Gestas").fill("1");
  await ficha.getByRole("button", { name: "Guardar ficha" }).click();
  await expect(page.getByText("Ficha guardada.")).toBeVisible();
  const urlFicha = page.url().split("?")[0];

  // Biblioteca: usar la plantilla de control prenatal
  await page.getByRole("navigation", { name: "Panel profesional" }).getByRole("link", { name: "Plantillas de ficha" }).click();
  await expect(page.getByRole("heading", { name: "Plantillas de ficha" })).toBeVisible();
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await page.locator("li", { hasText: "Matronería: control prenatal" }).getByRole("button", { name: "Usar y personalizar" }).click();
  await expect(page.getByText("Plantilla creada y en uso")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Matronería: control prenatal" })).toBeVisible();

  // Editor: agregar un campo de lista y quitar "Riesgo obstétrico"
  await page.getByLabel("Nuevo campo en la ficha").fill("Consultorio de origen");
  await page.getByRole("button", { name: "Agregar campo" }).first().click();
  await expect(page.getByRole("complementary", { name: "Así se verá" })).toContainText("Consultorio de origen");
  await page.getByRole("button", { name: "Quitar Riesgo obstétrico" }).click();
  await expect(page.getByText("Quitaste Riesgo obstétrico")).toBeVisible();
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(page.getByRole("button", { name: "Quitar Riesgo obstétrico" })).toBeVisible();
  await page.getByRole("button", { name: "Quitar Riesgo obstétrico" }).click();
  // Ocultar "Tratamiento" de los campos comunes
  await page.getByRole("checkbox", { name: "Tratamiento" }).uncheck();
  const axeEditor = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(axeEditor.violations.map((v) => v.id)).toEqual([]);
  await page.getByRole("button", { name: "Guardar plantilla" }).click();
  await expect(page.getByText("Guardado. Los cambios ya se ven")).toBeVisible();

  // La ficha usa la plantilla nueva y muestra el PAP como campo que ya no se usa
  await page.goto(urlFicha);
  await expect(ficha.getByText("Plantilla:")).toContainText("control prenatal");
  await expect(ficha.getByLabel("Consultorio de origen")).toBeVisible();
  await expect(ficha.getByLabel("Riesgo obstétrico")).toHaveCount(0);
  await expect(ficha.getByLabel("Tratamiento")).toHaveCount(0);
  await expect(ficha.getByLabel("Gestas")).toHaveValue("1");
  const retirados = ficha.getByRole("region", { name: "Campos que ya no usas" });
  await expect(retirados).toContainText("Último PAP");
  await expect(retirados).toContainText(/10 mar\.? 2025/);
  await ficha.getByLabel("Consultorio de origen").fill("CESFAM Ñuñoa");
  await ficha.getByRole("button", { name: "Guardar ficha" }).click();
  await expect(page.getByText("Ficha guardada.")).toBeVisible();
  await expect(ficha.getByLabel("Consultorio de origen")).toHaveValue("CESFAM Ñuñoa");
  await expect(retirados).toContainText(/10 mar\.? 2025/);

  // Al registrar una atención aparecen las mediciones de la plantilla prenatal
  await expect(page.getByLabel("Movimientos fetales")).toBeVisible();

  // Volver a la plantilla de la especialidad: el PAP vuelve a ser editable con su valor
  await page.goto("/panel/plantillas");
  await page.getByRole("button", { name: "Volver a la plantilla de mi especialidad" }).click();
  await expect(page.getByText("vuelven a la plantilla de tu especialidad")).toBeVisible();
  await page.goto(urlFicha);
  await expect(ficha.getByLabel("Último PAP")).toHaveValue("2025-03-10");

  const ancho = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(ancho).toBeLessThanOrEqual(0);
});
