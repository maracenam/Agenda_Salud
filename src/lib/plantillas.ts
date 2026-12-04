/**
 * CU-16: plantillas de ficha clínica.
 *
 * Una plantilla dice qué campos tiene la ficha de cada paciente y qué se mide en cada
 * atención. Hay plantillas predeterminadas (una por especialidad, más algunas variantes) y
 * las que arma cada profesional: copiando una predeterminada, duplicando una propia o desde
 * cero. La profesional puede agregar, quitar, renombrar y ordenar campos.
 *
 * Los valores se guardan en `datos_especialidad[slug]` por clave. Quitar un campo nunca borra
 * lo ya escrito en las fichas: el valor queda guardado y se muestra como "campo retirado".
 */
import { moduloDe, SLUGS_CON_MODULO, type Campo, type Datos, type Valor } from "@/lib/especialidades";

/** Campos comunes de la ficha que se pueden ocultar. Alergias no: es un dato de seguridad. */
export const COMUNES_FICHA = [
  { clave: "antecedentes", etiqueta: "Antecedentes mórbidos y quirúrgicos" },
  { clave: "medicamentos", etiqueta: "Medicamentos en uso" },
  { clave: "diagnostico", etiqueta: "Diagnóstico" },
  { clave: "tratamiento", etiqueta: "Tratamiento" },
  { clave: "observaciones", etiqueta: "Observaciones" },
] as const;

/** Campos comunes de cada atención que se pueden ocultar. El motivo siempre está. */
export const COMUNES_ATENCION = [
  { clave: "diagnostico", etiqueta: "Diagnóstico" },
  { clave: "indicaciones", etiqueta: "Indicaciones" },
  { clave: "notas", etiqueta: "Notas de evolución" },
] as const;

export type Oculto = `ficha.${(typeof COMUNES_FICHA)[number]["clave"]}` | `atencion.${(typeof COMUNES_ATENCION)[number]["clave"]}`;
export const OCULTABLES: Oculto[] = [
  ...COMUNES_FICHA.map((c) => `ficha.${c.clave}` as Oculto),
  ...COMUNES_ATENCION.map((c) => `atencion.${c.clave}` as Oculto),
];

export type Retirado = { clave: string; etiqueta: string };

export type Plantilla = {
  nombre: string;
  descripcion: string;
  /** Campos propios de la ficha de cada paciente. */
  ficha: Campo[];
  /** Lo que se mide en cada atención. */
  atencion: Campo[];
  /** Campos comunes que la profesional no usa. */
  ocultos: Oculto[];
  /** Campos que la profesional quitó: se recuerda su nombre para mostrar lo ya escrito. */
  retirados: Retirado[];
};

export type Predeterminada = Plantilla & { clave: string; especialidad: string };

export const LIMITES = {
  nombre: 80,
  descripcion: 300,
  camposFicha: 40,
  camposAtencion: 20,
  etiqueta: 80,
  unidad: 12,
  opciones: 20,
  opcion: 60,
  texto: 4000,
  filas: 6,
  retirados: 200,
  plantillasPorProfesional: 30,
} as const;

export const TIPOS: { tipo: Campo["tipo"]; nombre: string }[] = [
  { tipo: "texto", nombre: "Texto" },
  { tipo: "numero", nombre: "Número" },
  { tipo: "fecha", nombre: "Fecha" },
  { tipo: "opcion", nombre: "Lista de opciones" },
];

// Predeterminadas -----------------------------------------------------------------

const NOMBRES_ESPECIALIDAD: Record<string, string> = {
  matroneria: "Matronería",
  "medicina-general": "Medicina general",
  psicologia: "Psicología",
  nutricion: "Nutrición",
  kinesiologia: "Kinesiología",
  odontologia: "Odontología",
  fonoaudiologia: "Fonoaudiología",
  enfermeria: "Enfermería",
  podologia: "Podología",
  "terapia-ocupacional": "Terapia ocupacional",
  general: "Cualquier especialidad",
};

export const nombreEspecialidad = (slug: string) => NOMBRES_ESPECIALIDAD[slug] ?? slug;

const base = (slug: string): Predeterminada => {
  const m = moduloDe(slug);
  return {
    clave: slug,
    especialidad: slug,
    nombre: slug === "general" ? "Ficha general" : `${nombreEspecialidad(slug)}: ${m.tituloFicha.toLowerCase()}`,
    descripcion:
      slug === "general"
        ? "Antecedentes, diagnóstico, tratamiento y notas de evolución. Sirve para cualquier profesión."
        : `La ficha estándar de ${nombreEspecialidad(slug).toLowerCase()} en Agenda Salud.`,
    ficha: m.ficha,
    atencion: m.atencion,
    ocultos: [],
    retirados: [],
  };
};

/** Variantes pensadas para consultas frecuentes. Reusan las claves del módulo cuando calzan, para que el resumen clínico siga funcionando. */
const VARIANTES: Predeterminada[] = [
  {
    clave: "matroneria-prenatal",
    especialidad: "matroneria",
    nombre: "Matronería: control prenatal",
    descripcion: "Fórmula obstétrica, FUR y mediciones de cada control del embarazo.",
    ficha: [
      { clave: "gestas", etiqueta: "Gestas", tipo: "numero", min: 0, max: 30 },
      { clave: "partos", etiqueta: "Partos", tipo: "numero", min: 0, max: 30 },
      { clave: "abortos", etiqueta: "Abortos", tipo: "numero", min: 0, max: 30 },
      { clave: "cesareas", etiqueta: "Cesáreas", tipo: "numero", min: 0, max: 30 },
      { clave: "fur", etiqueta: "FUR", tipo: "fecha" },
      { clave: "grupo_rh", etiqueta: "Grupo y Rh", tipo: "opcion", opciones: ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] },
      { clave: "riesgo_obstetrico", etiqueta: "Riesgo obstétrico", tipo: "opcion", opciones: ["Bajo", "Alto"] },
      { clave: "peso_pregestacional", etiqueta: "Peso pregestacional", tipo: "numero", min: 30, max: 250, paso: 0.1, unidad: "kg" },
    ],
    atencion: [
      { clave: "peso", etiqueta: "Peso", tipo: "numero", min: 20, max: 250, paso: 0.1, unidad: "kg" },
      { clave: "presion", etiqueta: "Presión arterial", tipo: "texto", filas: 1, max: 10 },
      { clave: "altura_uterina", etiqueta: "Altura uterina", tipo: "numero", min: 0, max: 50, unidad: "cm" },
      { clave: "lcf", etiqueta: "Latidos cardiofetales", tipo: "numero", min: 0, max: 220, unidad: "lpm" },
      { clave: "movimientos_fetales", etiqueta: "Movimientos fetales", tipo: "opcion", opciones: ["Presentes", "Disminuidos", "Ausentes"] },
      { clave: "edema", etiqueta: "Edema", tipo: "opcion", opciones: ["No", "+", "++", "+++"] },
    ],
    ocultos: [],
    retirados: [],
  },
  {
    clave: "matroneria-ginecologia",
    especialidad: "matroneria",
    nombre: "Matronería: ginecología y anticoncepción",
    descripcion: "PAP, mamografía y método anticonceptivo, sin los campos del embarazo.",
    ficha: [
      { clave: "fur", etiqueta: "FUR", tipo: "fecha" },
      { clave: "ultimo_pap", etiqueta: "Último PAP", tipo: "fecha" },
      { clave: "resultado_pap", etiqueta: "Resultado del último PAP", tipo: "opcion", opciones: ["Normal", "Alterado", "Sin resultado"] },
      { clave: "ultima_mamografia", etiqueta: "Última mamografía", tipo: "fecha" },
      { clave: "metodo_anticonceptivo", etiqueta: "Método anticonceptivo", tipo: "texto", filas: 1, max: 200 },
      { clave: "inicio_metodo", etiqueta: "Inicio del método", tipo: "fecha" },
    ],
    atencion: [
      { clave: "peso", etiqueta: "Peso", tipo: "numero", min: 20, max: 250, paso: 0.1, unidad: "kg" },
      { clave: "presion", etiqueta: "Presión arterial", tipo: "texto", filas: 1, max: 10 },
    ],
    ocultos: [],
    retirados: [],
  },
  {
    clave: "psicologia-infantil",
    especialidad: "psicologia",
    nombre: "Psicología: infanto-juvenil",
    descripcion: "Para niños y adolescentes: colegio, con quién vive y quién acompaña a la sesión.",
    ficha: [
      { clave: "motivo_consulta", etiqueta: "Motivo de consulta inicial", tipo: "texto", filas: 2, max: 1000 },
      { clave: "curso", etiqueta: "Curso y colegio", tipo: "texto", filas: 1, max: 200 },
      { clave: "vive_con", etiqueta: "Vive con", tipo: "texto", filas: 1, max: 200 },
      { clave: "adulto_responsable", etiqueta: "Adulto responsable", tipo: "texto", filas: 1, max: 200 },
      { clave: "inicio_proceso", etiqueta: "Inicio del proceso", tipo: "fecha" },
    ],
    atencion: [
      { clave: "acompanante", etiqueta: "Asistió con", tipo: "texto", filas: 1, max: 100 },
      { clave: "riesgo", etiqueta: "Riesgo", tipo: "opcion", opciones: ["Sin riesgo", "Bajo", "Medio", "Alto"] },
    ],
    ocultos: ["ficha.tratamiento"],
    retirados: [],
  },
  {
    clave: "nutricion-deportiva",
    especialidad: "nutricion",
    nombre: "Nutrición: deportiva",
    descripcion: "Deporte, carga de entrenamiento y composición corporal en cada control.",
    ficha: [
      { clave: "talla", etiqueta: "Talla", tipo: "numero", min: 40, max: 230, unidad: "cm" },
      { clave: "deporte", etiqueta: "Deporte", tipo: "texto", filas: 1, max: 200 },
      { clave: "entrenamientos_semana", etiqueta: "Entrenamientos por semana", tipo: "numero", min: 0, max: 21 },
      { clave: "objetivo", etiqueta: "Objetivo", tipo: "opcion", opciones: ["Bajar de peso", "Subir de peso", "Mantener", "Deportivo", "Patología"] },
      { clave: "suplementos", etiqueta: "Suplementos", tipo: "texto", filas: 1, max: 300 },
    ],
    atencion: [
      { clave: "peso", etiqueta: "Peso", tipo: "numero", min: 2, max: 300, paso: 0.1, unidad: "kg" },
      { clave: "grasa", etiqueta: "Grasa corporal", tipo: "numero", min: 2, max: 70, paso: 0.1, unidad: "%" },
      { clave: "masa_muscular", etiqueta: "Masa muscular", tipo: "numero", min: 5, max: 150, paso: 0.1, unidad: "kg" },
    ],
    ocultos: [],
    retirados: [],
  },
];

export const PREDETERMINADAS: Predeterminada[] = [
  ...SLUGS_CON_MODULO.flatMap((slug) => [base(slug), ...VARIANTES.filter((v) => v.especialidad === slug)]),
  base("general"),
];

export const predeterminada = (clave: string) => PREDETERMINADAS.find((p) => p.clave === clave) ?? null;

/** La plantilla que usa una profesional que todavía no eligió ninguna: la de su especialidad. */
export const plantillaPorDefecto = (slug: string | null | undefined): Predeterminada =>
  predeterminada(slug && SLUGS_CON_MODULO.includes(slug) ? slug : "general")!;

/** Predeterminadas ordenadas con las de la especialidad de la profesional primero. */
export function predeterminadasPara(slug: string | null | undefined) {
  const propias = PREDETERMINADAS.filter((p) => p.especialidad === slug);
  const general = PREDETERMINADAS.filter((p) => p.especialidad === "general");
  const otras = PREDETERMINADAS.filter((p) => p.especialidad !== slug && p.especialidad !== "general");
  return { propias, otras: [...general, ...otras] };
}

// Claves ---------------------------------------------------------------------------

export const CLAVE = /^[a-z][a-z0-9_]{0,39}$/;
const PROHIBIDAS = new Set(["__proto__", "constructor", "prototype", "tostring", "valueof", "hasownproperty"]);

/** Clave estable para un campo nuevo a partir de su nombre ("Último PAP" → "ultimo_pap"). */
export function claveDesde(etiqueta: string, ocupadas: Iterable<string>): string {
  const usadas = new Set(ocupadas);
  let raiz = etiqueta
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 34);
  if (!/^[a-z]/.test(raiz)) raiz = `campo${raiz ? "_" + raiz : ""}`.slice(0, 34);
  let clave = raiz;
  for (let i = 2; usadas.has(clave) || PROHIBIDAS.has(clave); i++) clave = `${raiz}_${i}`;
  return clave;
}

// Validación -------------------------------------------------------------------------

type R<T> = { ok: T } | { error: string };
const esObjeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const texto = (v: unknown) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim() : "");
const finito = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v.replace(",", ".")) : NaN);

function validarCampo(c: unknown, donde: string): R<Campo> {
  if (!esObjeto(c)) return { error: `${donde}: campo no válido.` };
  const etiqueta = texto(c.etiqueta);
  if (!etiqueta) return { error: `${donde}: cada campo necesita un nombre.` };
  if (etiqueta.length > LIMITES.etiqueta) return { error: `${etiqueta.slice(0, 30)}…: el nombre puede tener hasta ${LIMITES.etiqueta} letras.` };
  const clave = typeof c.clave === "string" ? c.clave : "";
  if (!CLAVE.test(clave) || PROHIBIDAS.has(clave)) return { error: `${etiqueta}: identificador interno no válido.` };

  switch (c.tipo) {
    case "fecha":
      return { ok: { clave, etiqueta, tipo: "fecha" } };
    case "texto": {
      const filas = c.filas == null ? 1 : Math.round(finito(c.filas));
      const max = c.max == null ? 500 : Math.round(finito(c.max));
      if (!(filas >= 1 && filas <= LIMITES.filas)) return { error: `${etiqueta}: el alto debe ser de 1 a ${LIMITES.filas} líneas.` };
      if (!(max >= 1 && max <= LIMITES.texto)) return { error: `${etiqueta}: el largo máximo debe estar entre 1 y ${LIMITES.texto}.` };
      return { ok: { clave, etiqueta, tipo: "texto", filas, max } };
    }
    case "numero": {
      const min = finito(c.min);
      const max = finito(c.max);
      if (!Number.isFinite(min) || !Number.isFinite(max)) return { error: `${etiqueta}: indica el mínimo y el máximo.` };
      if (Math.abs(min) > 1e6 || Math.abs(max) > 1e6) return { error: `${etiqueta}: el rango es demasiado grande.` };
      if (min >= max) return { error: `${etiqueta}: el mínimo debe ser menor que el máximo.` };
      const paso = c.paso == null || c.paso === "" ? 1 : finito(c.paso);
      if (paso !== 1 && paso !== 0.1) return { error: `${etiqueta}: solo enteros o un decimal.` };
      const unidad = texto(c.unidad);
      if (unidad.length > LIMITES.unidad) return { error: `${etiqueta}: la unidad puede tener hasta ${LIMITES.unidad} letras.` };
      const campo: Campo = { clave, etiqueta, tipo: "numero", min, max };
      if (paso !== 1) campo.paso = paso;
      if (unidad) campo.unidad = unidad;
      return { ok: campo };
    }
    case "opcion": {
      if (!Array.isArray(c.opciones)) return { error: `${etiqueta}: agrega las opciones.` };
      const opciones = c.opciones.map(texto).filter(Boolean);
      if (opciones.length < 2) return { error: `${etiqueta}: una lista necesita al menos dos opciones.` };
      if (opciones.length > LIMITES.opciones) return { error: `${etiqueta}: hasta ${LIMITES.opciones} opciones.` };
      if (opciones.some((o) => o.length > LIMITES.opcion)) return { error: `${etiqueta}: cada opción puede tener hasta ${LIMITES.opcion} letras.` };
      if (new Set(opciones.map((o) => o.toLowerCase())).size !== opciones.length) return { error: `${etiqueta}: hay opciones repetidas.` };
      return { ok: { clave, etiqueta, tipo: "opcion", opciones } };
    }
    default:
      return { error: `${etiqueta}: tipo de campo no válido.` };
  }
}

function validarLista(v: unknown, max: number, donde: string): R<Campo[]> {
  if (v == null) return { ok: [] };
  if (!Array.isArray(v)) return { error: `${donde}: lista de campos no válida.` };
  if (v.length > max) return { error: `${donde}: puede tener hasta ${max} campos.` };
  const campos: Campo[] = [];
  const claves = new Set<string>();
  const nombres = new Set<string>();
  for (const c of v) {
    const r = validarCampo(c, donde);
    if ("error" in r) return r;
    if (claves.has(r.ok.clave)) return { error: `${r.ok.etiqueta}: está repetido.` };
    if (nombres.has(r.ok.etiqueta.toLowerCase())) return { error: `${donde}: hay dos campos llamados "${r.ok.etiqueta}".` };
    claves.add(r.ok.clave);
    nombres.add(r.ok.etiqueta.toLowerCase());
    campos.push(r.ok);
  }
  return { ok: campos };
}

/**
 * Valida una plantilla que llega desde el editor (o desde cualquier cliente). Solo deja pasar
 * lo que se conoce: propiedades extra se descartan, y cada campo se reconstruye desde cero.
 */
export function validarPlantilla(entrada: unknown): R<Omit<Plantilla, "retirados">> {
  if (!esObjeto(entrada)) return { error: "Plantilla no válida." };
  const nombre = texto(entrada.nombre);
  if (nombre.length < 2) return { error: "Ponle un nombre a la plantilla." };
  if (nombre.length > LIMITES.nombre) return { error: `El nombre puede tener hasta ${LIMITES.nombre} letras.` };
  const descripcion = texto(entrada.descripcion);
  if (descripcion.length > LIMITES.descripcion) return { error: `La descripción puede tener hasta ${LIMITES.descripcion} letras.` };
  const ficha = validarLista(entrada.ficha, LIMITES.camposFicha, "Ficha");
  if ("error" in ficha) return ficha;
  const atencion = validarLista(entrada.atencion, LIMITES.camposAtencion, "Cada atención");
  if ("error" in atencion) return atencion;
  const crudos = Array.isArray(entrada.ocultos) ? entrada.ocultos : [];
  const ocultos = OCULTABLES.filter((o) => crudos.includes(o));
  return { ok: { nombre, descripcion, ficha: ficha.ok, atencion: atencion.ok, ocultos } };
}

/**
 * Al guardar: los campos que estaban antes y ya no están pasan a "retirados", para poder
 * mostrar con su nombre lo que se escribió en ellos. Si un campo vuelve, deja de estar retirado.
 */
export function actualizarRetirados(antes: Pick<Plantilla, "ficha" | "atencion" | "retirados">, despues: Pick<Plantilla, "ficha" | "atencion">): Retirado[] {
  const ahora = new Set([...despues.ficha, ...despues.atencion].map((c) => c.clave));
  const mapa = new Map<string, string>();
  for (const r of antes.retirados) if (!ahora.has(r.clave)) mapa.set(r.clave, r.etiqueta);
  for (const c of [...antes.ficha, ...antes.atencion]) if (!ahora.has(c.clave)) mapa.set(c.clave, c.etiqueta);
  return [...mapa].map(([clave, etiqueta]) => ({ clave, etiqueta })).slice(-LIMITES.retirados);
}

/** Lee una plantilla guardada en la base sin confiar en su forma. Lo que no calza se omite. */
export function plantillaDesdeFila(fila: {
  nombre?: unknown;
  descripcion?: unknown;
  campos_ficha?: unknown;
  campos_atencion?: unknown;
  ocultos?: unknown;
  retirados?: unknown;
}): Plantilla {
  const lista = (v: unknown) => (Array.isArray(v) ? v.map((c) => validarCampo(c, "")).flatMap((r) => ("ok" in r ? [r.ok] : [])) : []);
  const retirados = Array.isArray(fila.retirados)
    ? fila.retirados.filter((r): r is Retirado => esObjeto(r) && typeof r.clave === "string" && CLAVE.test(r.clave) && typeof r.etiqueta === "string")
    : [];
  return {
    nombre: texto(fila.nombre) || "Plantilla",
    descripcion: texto(fila.descripcion),
    ficha: lista(fila.campos_ficha),
    atencion: lista(fila.campos_atencion),
    ocultos: Array.isArray(fila.ocultos) ? OCULTABLES.filter((o) => (fila.ocultos as unknown[]).includes(o)) : [],
    retirados,
  };
}

/** Columnas para guardar una plantilla en la tabla plantillas_ficha. */
export const aFila = (p: Plantilla) => ({
  nombre: p.nombre,
  descripcion: p.descripcion || null,
  campos_ficha: p.ficha,
  campos_atencion: p.atencion,
  ocultos: p.ocultos,
  retirados: p.retirados,
});

// Uso en la ficha ---------------------------------------------------------------------

export const visible = (p: Pick<Plantilla, "ocultos">, oculto: Oculto) => !p.ocultos.includes(oculto);

/**
 * Datos nuevos de la ficha: se reemplazan los campos que la plantilla muestra y se conservan
 * los demás (campos quitados u otras plantillas). Así quitar un campo no borra lo escrito.
 */
export function fusionarDatos(previos: Datos, campos: Campo[], leidos: Datos): Datos {
  const resultado: Datos = {};
  const enPlantilla = new Set(campos.map((c) => c.clave));
  for (const [k, v] of Object.entries(previos)) if (!enPlantilla.has(k)) resultado[k] = v;
  for (const [k, v] of Object.entries(leidos)) resultado[k] = v;
  return resultado;
}

const humanizar = (clave: string) => {
  const t = clave.replace(/_/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** Datos guardados en campos que la plantilla ya no muestra, con el mejor nombre conocido. */
export function camposRetirados(datos: Datos, p: Pick<Plantilla, "ficha" | "atencion" | "retirados">): { clave: string; etiqueta: string; valor: Valor }[] {
  const actuales = new Set([...p.ficha, ...p.atencion].map((c) => c.clave));
  const nombres = new Map<string, string>();
  for (const pre of PREDETERMINADAS) for (const c of [...pre.ficha, ...pre.atencion]) if (!nombres.has(c.clave)) nombres.set(c.clave, c.etiqueta);
  for (const r of p.retirados) nombres.set(r.clave, r.etiqueta);
  return Object.entries(datos)
    .filter(([k, v]) => !actuales.has(k) && v !== "" && v != null)
    .map(([clave, valor]) => ({ clave, etiqueta: nombres.get(clave) ?? humanizar(clave), valor }));
}

/** Copia una plantilla con otro nombre (para duplicar o para personalizar una predeterminada). */
export function copiar(p: Plantilla, nombre?: string): Plantilla {
  const n = (nombre ?? `${p.nombre} (copia)`).slice(0, LIMITES.nombre);
  const { descripcion, ficha, atencion, ocultos } = structuredClone(p);
  return { nombre: n, descripcion, ficha, atencion, ocultos, retirados: [] };
}

/** Campo vacío para el editor. */
export function campoNuevo(tipo: Campo["tipo"], etiqueta: string, ocupadas: Iterable<string>): Campo {
  const clave = claveDesde(etiqueta || "campo", ocupadas);
  switch (tipo) {
    case "numero":
      return { clave, etiqueta, tipo, min: 0, max: 100 };
    case "fecha":
      return { clave, etiqueta, tipo };
    case "opcion":
      return { clave, etiqueta, tipo, opciones: ["Sí", "No"] };
    default:
      return { clave, etiqueta, tipo: "texto", filas: 1, max: 500 };
  }
}

/**
 * Si la profesional cambió las opciones o el rango de un campo, lo que ya estaba escrito en
 * una ficha podría dejar de ser válido y perderse al guardar. Aquí cada campo acepta además
 * el valor que ya tenía esa ficha: la opción antigua sigue en la lista y el rango se estira.
 */
export function admitirPrevios(campos: Campo[], datos: Datos): Campo[] {
  return campos.map((c) => {
    const v = datos[c.clave];
    if (c.tipo === "opcion" && typeof v === "string" && v && !c.opciones.includes(v)) return { ...c, opciones: [...c.opciones, v] };
    if (c.tipo === "numero" && typeof v === "number" && (v < c.min || v > c.max)) return { ...c, min: Math.min(c.min, v), max: Math.max(c.max, v) };
    return c;
  });
}
