import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { crearCuenta, lunes, profesionalLista } from "../integracion/apoyo";

/**
 * Ley 20.584 en el navegador: la paciente lee su ficha, autoriza a un tercero, el tercero
 * acepta con su cuenta y la lee, la profesional ve ese acceso en el registro y la paciente
 * le quita el permiso. Con CAPTURAS=<carpeta> guarda las pantallas.
 */
const CLAVE_API = "clave-segura-123";
const CAPTURAS = process.env.CAPTURAS;

async function ingresar(page: Page, email: string) {
  await page.context().clearCookies();
  await page.goto("/ingresar");
  await page.getByLabel("Correo").fill(email);
  await page.getByLabel("Contraseña").fill(CLAVE_API);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/ingresar"));
}

async function captura(page: Page, nombre: string, ancho: string) {
  if (!CAPTURAS) return;
  await page.screenshot({ path: `${CAPTURAS}/${nombre}-${ancho}.png`, fullPage: true });
}

async function sinViolaciones(page: Page) {
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 120)).join(" | ")}`)).toEqual([]);
}

test("la paciente lee su ficha, autoriza a un tercero y le quita el permiso", async ({ page }, info) => {
  const ancho = info.project.name === "celular" ? "390" : "1440";
  const pro = await profesionalLista("matroneria", "Camila Soto Fuentes");
  const pac = await crearCuenta({ rol: "paciente", nombre: "Valentina Rojas Díaz" });
  const ter = await crearCuenta({ rol: "paciente", nombre: "Tomás Rojas" });
  await pac.c.rpc("reservar_cita", { p_servicio: pro.servicio, p_inicio: lunes(9).iso });
  const { data: ficha } = await pro.c
    .from("fichas")
    .insert({
      profesional_id: pro.id, paciente_id: pac.id, alergias: "Penicilina",
      antecedentes: "Sin antecedentes mórbidos. Apendicectomía en 2019.", diagnostico: "Embarazo de 14 semanas, normal",
      datos_especialidad: { matroneria: { fur: "2026-08-28", gestas: 1, partos: 0 } },
    })
    .select("id").single();
  await pro.c.from("atenciones").insert({
    ficha_id: ficha!.id, profesional_id: pro.id, paciente_id: pac.id, motivo: "Control prenatal",
    diagnostico: "Embarazo normal", indicaciones: "Ácido fólico 1 mg al día.\nEcografía en 4 semanas.",
    datos_especialidad: { matroneria: { presion: "110/70", peso: 62.5 } },
  });

  // La titular ve su ficha en solo lectura, y su apertura queda registrada.
  await ingresar(page, pac.email);
  await page.getByRole("link", { name: "Mi ficha", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Mi ficha clínica" })).toBeVisible();
  await page.getByRole("link", { name: "Ver ficha" }).click();
  await expect(page.getByRole("heading", { name: "Tu ficha con Camila Soto Fuentes" })).toBeVisible();
  await expect(page.getByText("Penicilina")).toBeVisible();
  await expect(page.getByText("Ácido fólico 1 mg al día.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Guardar/ })).toHaveCount(0);
  await sinViolaciones(page);
  await captura(page, "ficha-paciente", ancho);

  // Autoriza a alguien desde el formulario.
  await page.goto("/fichas");
  await page.getByLabel("Nombre").fill("Tomás Rojas");
  await page.getByLabel("Relación").fill("Pareja");
  await page.getByLabel("Correo").fill(ter.email);
  await page.getByLabel("Qué puede ver").selectOption({ label: "Solo mi ficha con Camila Soto Fuentes" });
  await page.getByRole("button", { name: "Enviar invitación" }).click();
  await expect(page.getByText(`Enviamos la invitación a ${ter.email}`)).toBeVisible();
  await expect(page.locator("li", { hasText: "Tomás Rojas" }).getByText("Invitación enviada")).toBeVisible();
  await expect(page.locator("ol[aria-label='Registro de accesos']")).toContainText("Dio permiso a Tomás Rojas");

  // El enlace solo viaja por correo: la prueba pide uno nuevo por la API, igual que el formulario.
  await pac.c.rpc("revocar_autorizacion", { p_autorizacion: (await pac.c.from("autorizaciones_ficha").select("id").is("revocada_en", null).single()).data!.id });
  const { data: inv } = await pac.c.rpc("autorizar_tercero", { p_nombre: "Tomás Rojas", p_email: ter.email, p_relacion: "Pareja", p_profesional: pro.id });

  // El tercero acepta con su cuenta y lee la ficha.
  await ingresar(page, ter.email);
  await page.goto(`/fichas/aceptar?t=${inv.token}`);
  await sinViolaciones(page);
  await captura(page, "aceptar-tercero", ancho);
  await page.getByRole("button", { name: "Aceptar y ver la ficha" }).click();
  await expect(page.getByText("Ya puedes ver la ficha de Valentina Rojas Díaz")).toBeVisible();
  await page.getByRole("link", { name: "Ver ficha" }).click();
  await expect(page.getByRole("heading", { name: "Ficha de Valentina Rojas Díaz con Camila Soto Fuentes" })).toBeVisible();
  await expect(page.getByText("te autorizó a ver esta ficha")).toBeVisible();
  await captura(page, "ficha-tercero", ancho);
  const urlTercero = page.url();

  // La profesional ve en su ficha que el tercero la abrió.
  await ingresar(page, pro.email);
  await page.goto(`/panel/pacientes/${pac.id}`);
  const registro = page.locator("details", { hasText: "Registro de accesos" });
  await expect(registro).toHaveAttribute("open", "");
  await expect(registro).toContainText("Tomás Rojas");
  await expect(registro).toContainText("Persona autorizada");
  await registro.scrollIntoViewIfNeeded();
  await captura(page, "panel-registro-accesos", ancho);

  // La paciente ve el registro y quita el permiso.
  await ingresar(page, pac.email);
  await page.goto("/fichas");
  await expect(page.locator("ol[aria-label='Registro de accesos']")).toContainText("Tomás Rojas");
  await expect(page.locator("li", { hasText: ter.email }).getByText("Puede ver")).toBeVisible();
  await sinViolaciones(page);
  await captura(page, "mi-ficha", ancho);
  await page.getByRole("button", { name: "Quitar permiso a Tomás Rojas" }).click();
  await expect(page.getByText("Permiso quitado")).toBeVisible();

  // El tercero pierde el acceso de inmediato.
  await ingresar(page, ter.email);
  const r = await page.goto(urlTercero);
  expect(r?.status()).toBe(404);
});

test("la colega ve el resumen de la derivación solo si la paciente lo autoriza", async ({ page }, info) => {
  const ancho = info.project.name === "celular" ? "390" : "1440";
  const mat = await profesionalLista("matroneria", "Camila Soto Fuentes");
  const nut = await profesionalLista("nutricion", "Nora Núñez Parra");
  const pac = await crearCuenta({ rol: "paciente", nombre: "Valentina Rojas Díaz" });
  await pac.c.rpc("reservar_cita", { p_servicio: mat.servicio, p_inicio: lunes(9).iso });
  await mat.c.rpc("derivar_paciente", {
    p_paciente: pac.id, p_a_profesional: nut.id, p_motivo: "Diabetes gestacional",
    p_resumen: "Embarazo de 24 semanas. PTGO alterada (glicemia 2 h: 165 mg/dl).\nAlergias: Penicilina",
  });

  // La colega no ve el resumen todavía.
  await ingresar(page, nut.email);
  await page.goto("/panel/derivaciones");
  await expect(page.getByText("Lo verás cuando la paciente lo autorice")).toBeVisible();
  await expect(page.getByText("PTGO alterada")).toHaveCount(0);

  // La paciente lo lee y lo autoriza desde Mis citas.
  await ingresar(page, pac.email);
  await page.goto("/mis-citas");
  await expect(page.getByRole("heading", { name: "¿Compartes este resumen con Nora Núñez Parra?" })).toBeVisible();
  await expect(page.getByText("PTGO alterada")).toBeVisible();
  await sinViolaciones(page);
  await captura(page, "autorizar-resumen", ancho);
  await page.getByRole("button", { name: "Sí, que lo vea" }).click();
  await expect(page.getByText("Tu nueva profesional ya puede ver el resumen")).toBeVisible();

  // Ahora la colega lo ve, y la lectura queda en el registro de la paciente.
  await ingresar(page, nut.email);
  await page.goto("/panel/derivaciones");
  await expect(page.getByText("Resumen clínico, autorizado por la paciente")).toBeVisible();
  await expect(page.getByText("PTGO alterada")).toBeVisible();
  await sinViolaciones(page);
  await captura(page, "derivacion-con-resumen", ancho);
  await ingresar(page, pac.email);
  await page.goto("/fichas");
  await expect(page.locator("ol[aria-label='Registro de accesos']")).toContainText("Leyó el resumen de derivación");
});
