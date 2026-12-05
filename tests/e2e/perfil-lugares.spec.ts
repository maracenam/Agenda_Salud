import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * Mi perfil: agregar y editar lugares de atención sin salir de la página y sin perder lo escrito.
 * Si la profesional sale igual (por ejemplo a Horarios y lugares), al volver recupera el borrador.
 */
const s = process.env.E2E_SUFIJO ?? "local";
const CLAVE = "Clave-Segura-2026!";
const CAPTURAS = process.env.E2E_CAPTURAS;

async function captura(page: Page, nombre: string, proyecto: string) {
  if (!CAPTURAS) return;
  await page.screenshot({ path: `${CAPTURAS}/${nombre}-${proyecto === "celular" ? "390" : "1440"}.png`, fullPage: true });
}

test("Mi perfil: lugares en un diálogo y borrador que no se pierde", async ({ page }, info) => {
  const email = `perfil-lugares-${info.project.name}-${s}@prueba.test`;
  await page.context().clearCookies();
  await page.goto("/registro?rol=profesional");
  await page.getByLabel("Tu especialidad").selectOption("psicologia");
  await page.getByLabel("Nombre completo").fill("Paula Perfil");
  await page.getByLabel("Correo").fill(email);
  await page.getByLabel("Contraseña").fill(CLAVE);
  await page.getByText("Acepto que mis datos").click();
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/registro"));

  await page.goto("/panel/perfil");
  const titulo = page.getByLabel("Título");
  const bio = page.getByLabel("Presentación");
  await titulo.fill("Psicóloga clínica, PUC");
  await bio.fill("Psicoterapia para adultos: ansiedad y duelo.");
  await page.getByLabel(/Teléfono de la consulta/).fill("+56 2 2345 6789");

  // 1. Editar el lugar inicial en el diálogo
  await page.getByRole("button", { name: /^Editar / }).first().click();
  const dialogo = page.getByRole("dialog", { name: "Editar lugar" });
  await expect(dialogo).toBeVisible();
  await dialogo.getByLabel("Nombre del lugar").fill("Consulta Providencia");
  await dialogo.getByLabel("Dirección").fill("Av. Providencia 2344");
  await dialogo.getByLabel("Comuna").fill("Providencia");
  await dialogo.getByRole("button", { name: "Guardar lugar" }).click();
  await expect(dialogo).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "Lugar guardado." })).toBeVisible();
  await expect(page.getByText("Av. Providencia 2344, Providencia")).toBeVisible();
  // Lo escrito en el perfil sigue ahí y la URL no cambió
  await expect(page).toHaveURL(/\/panel\/perfil$/);
  await expect(titulo).toHaveValue("Psicóloga clínica, PUC");
  await expect(bio).toHaveValue("Psicoterapia para adultos: ansiedad y duelo.");

  // 2. Agregar otro lugar; un error se muestra en el diálogo sin cerrarlo
  await page.getByRole("button", { name: "Agregar otro lugar" }).click();
  const nuevo = page.getByRole("dialog", { name: "Agregar un lugar" });
  await nuevo.getByLabel("Nombre del lugar").fill("consulta providencia");
  await nuevo.getByRole("button", { name: "Agregar lugar" }).click();
  await expect(nuevo.getByRole("alert")).toContainText("Ya tienes un lugar con ese nombre.");
  await nuevo.getByLabel("Nombre del lugar").fill("Centro Médico Norte");
  await nuevo.getByLabel("Dirección").fill("Av. Recoleta 500");
  await nuevo.getByLabel("Comuna").fill("Recoleta");
  await captura(page, "dialogo-agregar", info.project.name);
  await nuevo.getByRole("button", { name: "Agregar lugar" }).click();
  await expect(nuevo).toBeHidden();
  await expect(page.getByText("Av. Recoleta 500, Recoleta")).toBeVisible();
  await expect(titulo).toHaveValue("Psicóloga clínica, PUC");
  await captura(page, "perfil-con-lugares", info.project.name);

  // Cancelar no guarda nada
  await page.getByRole("button", { name: "Agregar otro lugar" }).click();
  await page.getByRole("dialog").getByLabel("Nombre del lugar").fill("No va");
  await page.getByRole("dialog").getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByText("No va")).toHaveCount(0);

  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  // 3. Si sale a Horarios y vuelve, recupera lo escrito sin guardar
  await page.getByRole("link", { name: "Horarios y lugares" }).last().click();
  await page.waitForURL(/\/panel\/horarios/);
  await expect(page.getByText("Centro Médico Norte").first()).toBeVisible();
  await page.goBack();
  await page.waitForURL(/\/panel\/perfil/);
  await expect(page.getByText("Recuperamos lo que llevabas escrito sin guardar.")).toBeVisible();
  await expect(titulo).toHaveValue("Psicóloga clínica, PUC");
  await expect(bio).toHaveValue("Psicoterapia para adultos: ansiedad y duelo.");
  await captura(page, "perfil-recuperado", info.project.name);

  // 4. Al guardar el perfil el borrador se borra
  await page.getByRole("button", { name: "Guardar perfil" }).click();
  await expect(page.getByText("Perfil guardado.")).toBeVisible();
  await page.goto("/panel/perfil");
  await expect(titulo).toHaveValue("Psicóloga clínica, PUC");
  await expect(page.getByText("Recuperamos lo que llevabas escrito")).toHaveCount(0);

  // 5. Descartar vuelve a lo guardado
  await bio.fill("Cambio que no quiero");
  await page.goto("/panel/servicios");
  await page.goto("/panel/perfil");
  await expect(bio).toHaveValue("Cambio que no quiero");
  await page.getByRole("button", { name: "Descartar cambios" }).click();
  await expect(bio).toHaveValue("Psicoterapia para adultos: ansiedad y duelo.");
  await page.reload();
  await expect(page.getByText("Recuperamos lo que llevabas escrito")).toHaveCount(0);
});
