import { expect, test, type Page } from "@playwright/test";

/**
 * CU-16 en el navegador: la profesional atiende en dos lugares (lunes en el norte, miércoles
 * en el sur), la paciente elige dónde atenderse al reservar y la agenda se filtra por lugar.
 */
const s = process.env.E2E_SUFIJO ?? "local";
const CLAVE = "Clave-Segura-2026!";
const CAPTURAS = process.env.E2E_CAPTURAS;

function proximoLunes(mas = 0) {
  const hoy = new Date(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date()) + "T12:00:00Z");
  const dow = hoy.getUTCDay();
  hoy.setUTCDate(hoy.getUTCDate() + ((8 - dow) % 7 || 7) + 7 + mas);
  return hoy.toISOString().slice(0, 10);
}

async function captura(page: Page, nombre: string, proyecto: string) {
  if (!CAPTURAS) return;
  await page.screenshot({ path: `${CAPTURAS}/${nombre}-${proyecto === "celular" ? "390" : "1440"}.png`, fullPage: true });
}

async function registrar(page: Page, datos: { nombre: string; email: string; profesional?: boolean }) {
  await page.context().clearCookies();
  await page.goto(datos.profesional ? "/registro?rol=profesional" : "/registro");
  if (datos.profesional) await page.getByLabel("Tu especialidad").selectOption("matroneria");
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

async function agregarFranja(page: Page, dia: string, desde: string, hasta: string, lugar: string) {
  const form = page.locator("form", { has: page.getByRole("button", { name: "Agregar franja" }) });
  await form.getByLabel("Día").selectOption({ label: dia });
  await form.getByLabel("Desde").fill(desde);
  await form.getByLabel("Hasta").fill(hasta);
  await form.getByLabel("Lugar").selectOption({ label: lugar });
  await form.getByRole("button", { name: "Agregar franja" }).click();
}

test("atiende en dos lugares, la paciente elige dónde y la agenda se filtra por lugar", async ({ page }, info) => {
  const sufijo = `${s}-${info.project.name}`;
  const pro = { nombre: `Marta Dos Sedes ${sufijo}`, email: `sedes-${sufijo}@prueba.test`, profesional: true };
  const pac = { nombre: `Paula Sur ${sufijo}`, email: `paula-sur-${sufijo}@prueba.test` };

  // 1. La profesional arma sus dos lugares y su semana
  await registrar(page, pro);
  await page.goto("/panel/servicios");
  await page.locator("form button", { hasText: /Control|Consulta|Atención/ }).first().click();
  await expect(page.getByText("Prestación guardada.")).toBeVisible();

  await page.goto("/panel/horarios");
  await expect(page.getByRole("heading", { name: "Dónde atiendes" })).toBeVisible();
  const inicial = page.locator("li details", { hasText: "Mi consulta" });
  await inicial.getByText("Editar", { exact: true }).click();
  await inicial.getByLabel("Nombre del lugar").fill("Centro Médico Norte");
  await inicial.getByLabel("Dirección").fill("Av. Recoleta 1200");
  await inicial.getByLabel("Comuna").fill("Recoleta");
  await inicial.getByRole("button", { name: "Guardar lugar" }).click();
  await expect(page.getByText("Lugar guardado.")).toBeVisible();

  const agregar = page.locator("#agregar-lugar");
  await agregar.getByText("Agregar otro lugar").click();
  await agregar.getByLabel("Nombre del lugar").fill("Consulta Sur");
  await agregar.getByLabel("Dirección").fill("Gran Avenida 5000, of. 21");
  await agregar.getByLabel("Comuna").fill("San Miguel");
  await agregar.getByLabel(/Cómo llegar/).fill("Piso 2, frente al ascensor");
  await agregar.getByRole("button", { name: "Agregar lugar" }).click();
  await expect(page.getByText("Lugar agregado.")).toBeVisible();
  await expect(page.getByRole("group", { name: "Lugar de las franjas nuevas" })).toBeVisible();

  await agregarFranja(page, "Lunes", "09:00", "13:00", "Centro Médico Norte");
  await agregarFranja(page, "Miércoles", "10:00", "14:00", "Consulta Sur");
  // Un cruce entre lugares el mismo día no se acepta
  await agregarFranja(page, "Lunes", "12:00", "15:00", "Consulta Sur");
  await expect(page.getByText(/Se cruza con la franja de 09:00 a 13:00/)).toBeVisible();
  await page.getByRole("button", { name: "Guardar horarios" }).click();
  await expect(page.getByText("Horarios guardados.")).toBeVisible();
  await page.reload();
  await expect(page.locator("li details", { hasText: "Consulta Sur" })).toContainText("mié · 4 h");
  await captura(page, "horarios-lugares", info.project.name);

  await page.goto("/panel/perfil");
  await page.getByText("Publicar mi página").click();
  await page.getByRole("button", { name: "Guardar perfil" }).click();
  await expect(page.getByText("Tu página está publicada")).toBeVisible();
  const publica = await page.getByRole("link", { name: "Abrir mi página pública" }).getAttribute("href");

  // 2. La paciente ve los dos lugares y reserva en el sur
  await registrar(page, pac);
  await page.goto(publica!);
  await expect(page.getByRole("heading", { name: "Dónde atiende" })).toBeVisible();
  await expect(page.getByText("Gran Avenida 5000, of. 21, San Miguel")).toBeVisible();
  await captura(page, "perfil-publico-lugares", info.project.name);
  await page.getByRole("link", { name: /Control|Consulta|Atención/ }).first().click();
  await page.waitForURL(/\/reservar\?servicio=/);
  const donde = page.getByRole("navigation", { name: "¿Dónde te quieres atender?" });
  await expect(donde).toBeVisible();
  await donde.getByRole("link", { name: /Consulta Sur/ }).click();
  await expect(page).toHaveURL(/lugar=/);
  await expect(page.getByRole("complementary")).toContainText("Piso 2, frente al ascensor");
  // Solo los miércoles atiende en el sur: se elige el miércoles de la semana de prueba
  await page.goto(`${page.url()}&fecha=${proximoLunes(2)}`);
  const hora = page.locator("label:has(input[name=inicio])").first();
  await hora.click();
  await captura(page, "reservar-lugar", info.project.name);
  await page.getByRole("button", { name: "Confirmar reserva" }).click();
  await expect(page).toHaveURL(/\/mis-citas/);
  await expect(page.getByRole("region", { name: "Tu próxima hora" })).toContainText("Consulta Sur");
  await captura(page, "mis-citas-lugar", info.project.name);

  // 3. La profesional filtra su agenda por lugar
  await ingresar(page, pro.email);
  const miercoles = proximoLunes(2);
  await page.goto(`/panel?fecha=${miercoles}&vista=dia`);
  const filtro = page.getByRole("navigation", { name: "Filtrar por lugar" });
  await filtro.getByRole("link", { name: "Consulta Sur" }).click();
  await expect(page).toHaveURL(/lugar=/);
  await expect(page.getByRole("link", { name: new RegExp(pac.nombre) }).first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Cita elegida" })).toContainText("Gran Avenida 5000");
  await captura(page, "agenda-filtro-lugar", info.project.name);
  await filtro.getByRole("link", { name: "Centro Médico Norte" }).click();
  await expect(page.getByText("Sin citas en Centro Médico Norte")).toBeVisible();

  // 4. Nueva cita: se elige el lugar y solo aparecen sus días
  await page.goto(`/panel/citas/nueva?paciente=nueva&fecha=${proximoLunes()}`);
  const lugar = page.getByRole("navigation", { name: "Lugar" });
  await expect(lugar).toBeVisible();
  await lugar.getByRole("link", { name: /Centro Médico Norte/ }).click();
  await expect(page.locator("label:has(input[name=inicio])").first()).toBeVisible();
  await captura(page, "nueva-cita-lugar", info.project.name);

  // En el celular nada desborda
  const ancho = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(ancho).toBeLessThanOrEqual(0);
});
