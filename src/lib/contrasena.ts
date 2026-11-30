// Validación de contraseñas al registrarse. Supabase en plan gratis no revisa contraseñas
// filtradas (HaveIBeenPwned), así que la app rechaza las más comunes y las obvias.

export const LARGO_MINIMO = 10;
// bcrypt (Supabase Auth) solo usa los primeros 72 bytes.
export const LARGO_MAXIMO = 72;

// Contraseñas y raíces más usadas en filtraciones, más las típicas de Chile y del rubro.
// Se comparan en minúsculas, sin tildes y sin números ni símbolos al final ("Matrona2024!" → "matrona").
const COMUNES = new Set([
  "123456", "1234567", "12345678", "123456789", "1234567890", "12345678910", "0123456789",
  "987654321", "9876543210", "111111", "000000", "121212", "123123", "112233", "123321", "654321",
  "password", "passw0rd", "contrasena", "contrasenia", "clave", "miclave", "secreto", "acceso",
  "qwerty", "qwertyuiop", "asdfgh", "asdfghjkl", "zxcvbnm", "qazwsx", "1q2w3e4r", "1qaz2wsx",
  "abc123", "abcdef", "abcdefgh", "abcdefghij", "iloveyou", "teamo", "teamomucho", "tequiero",
  "admin", "administrador", "root", "usuario", "user", "login", "welcome", "bienvenido", "bienvenida",
  "letmein", "monkey", "dragon", "master", "sunshine", "princess", "football", "baseball", "superman",
  "batman", "shadow", "michael", "jennifer", "charlie", "trustno1", "starwars", "pokemon", "naruto",
  "futbol", "colocolo", "albo", "lauchile", "universidaddechile", "lau", "catolica", "chile", "chilechile",
  "santiago", "valparaiso", "concepcion", "vinadelmar", "temuco", "antofagasta",
  "matrona", "matron", "doctor", "doctora", "medico", "medica", "enfermera", "enfermero", "salud",
  "paciente", "consulta", "clinica", "hospital", "cesfam", "agenda", "agendasalud", "kinesiologo",
  "psicologo", "psicologa", "nutricionista", "dentista",
  "maria", "jose", "juan", "francisco", "camila", "valentina", "sofia", "martina", "isidora",
  "benjamin", "vicente", "matias", "javiera", "constanza", "fernanda", "catalina", "daniela",
  "amor", "familia", "mama", "papa", "hijo", "hija", "dios", "jesus", "diosesamor", "felicidad",
]);

// Los mismos símbolos que acepta Supabase Auth.
const SIMBOLOS = /[!@#$%^&*()_+\-=\[\]{};'\\:"|<>?,./`~]/;

function unir(xs: string[]) {
  return xs.length === 1 ? xs[0] : `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}`;
}

export const AYUDA_CONTRASENA =
  "Al menos 10 caracteres, con mayúscula, minúscula, número y símbolo (como ! # $ % - _ .). Evita tu nombre, tu correo o claves comunes.";

function normalizar(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function raiz(s: string) {
  // Quita números y símbolos del final y del inicio: "!!Matrona2024" → "matrona".
  return normalizar(s).replace(/^[^a-z]+|[^a-z]+$/g, "");
}

/** Devuelve el motivo del rechazo, o null si la contraseña sirve. */
export function problemaContrasena(
  password: string,
  datos: { email?: string; nombre?: string } = {},
): string | null {
  if (password.length < LARGO_MINIMO) return `La contraseña debe tener al menos ${LARGO_MINIMO} caracteres.`;
  if (new TextEncoder().encode(password).length > LARGO_MAXIMO) return "La contraseña es demasiado larga (máximo 72 caracteres).";

  // Supabase Auth (Attack Protection) exige minúscula, mayúscula, número y símbolo.
  // Lo revisamos antes para decir exactamente qué falta.
  const falta: string[] = [];
  if (!/[a-z]/.test(password)) falta.push("una minúscula");
  if (!/[A-Z]/.test(password)) falta.push("una mayúscula");
  if (!/[0-9]/.test(password)) falta.push("un número");
  if (!SIMBOLOS.test(password)) falta.push("un símbolo (como ! # $ % - _ .)");
  if (falta.length) return `A tu contraseña le falta ${unir(falta)}.`;

  const n = normalizar(password);
  const r = raiz(password);
  if (COMUNES.has(n) || (r.length > 0 && COMUNES.has(r)) || /^\d+$/.test(n) && COMUNES.has(n.slice(0, 10))) {
    return "Esa contraseña es muy común. Elige otra que no sea fácil de adivinar.";
  }
  if (new Set(n).size < 4) return "La contraseña repite demasiado los mismos caracteres.";
  if (/^(0123456789|1234567890|9876543210|abcdefghij|qwertyuiop)/.test(n)) {
    return "Evita secuencias de teclado o de números.";
  }

  const usuario = normalizar(datos.email?.split("@")[0] ?? "");
  if (usuario.length >= 4 && n.includes(usuario)) return "La contraseña no puede contener tu correo.";
  for (const parte of normalizar(datos.nombre ?? "").split(/\s+/)) {
    if (parte.length >= 4 && r === parte) return "La contraseña no puede ser tu nombre.";
  }
  return null;
}
