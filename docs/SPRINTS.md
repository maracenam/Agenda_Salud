# Iteración multiespecialidad: un sprint por caso de uso

Objetivo: abrir Agenda Salud a todas las profesiones de la salud, no solo a matronas, sin perder lo que ya funcionaba para matronería. Cada sprint cerró con su integración verificada (pruebas automáticas que pasan contra Supabase local) antes de empezar el siguiente.

## Especialidades activas

Matronería, Medicina general, Psicología, Nutrición, Kinesiología, Odontología, Fonoaudiología, Terapia ocupacional, Enfermería y Podología. Cada una tiene un **módulo** en `src/lib/especialidades.ts` con:

- campos propios de la ficha clínica (por ejemplo FUR y fórmula obstétrica en matronería, peso y talla con IMC en nutrición, zona tratada y EVA en kinesiología, piezas tratadas y riesgo de caries en odontología);
- mediciones que se registran en cada atención;
- prestaciones sugeridas y ejemplos de motivo de consulta;
- tarjetas del resumen clínico (edad gestacional, IMC, sesiones realizadas, etc.).

Los datos propios se guardan en `datos_especialidad` (jsonb, un objeto por módulo). Si una profesional cambia de especialidad, lo anterior no se pierde. Los campos gineco-obstétricos existentes se migraron a `datos_especialidad.matroneria` sin pérdida.

Agregar una especialidad nueva = una fila en `especialidades` + un módulo en `especialidades.ts`. Sin un módulo, la especialidad usa la ficha general.

## Sprints

| Sprint | Caso de uso | RF | Qué cambió | Cómo se verificó la integración |
|---|---|---|---|---|
| 1 | CU-01 Registrarse como profesional de cualquier especialidad | RF-01 | Selector de especialidad en `/registro`, validado en servidor y en el trigger `crear_perfil` | pgTAP `rf01`, unitarias `rf01`, E2E alta de nutricionista y kinesiólogo |
| 2 | CU-02 Buscar profesional por especialidad y comuna | RF-02 | Directorio con chips por especialidad, búsqueda con comodines escapados | pgTAP `rf02`, unitarias `rf02`, pentest (comodines) |
| 3 | CU-03 Configurar perfil y especialidad | RF-02 | `/panel/perfil`: especialidad (solo activas), teléfono de consulta público separado del personal | pgTAP `rf02` (política con check) |
| 4 | CU-04 Definir prestaciones | RF-03 | Sugerencias de prestaciones según el módulo | E2E (prestación creada por cada profesional) |
| 5 | CU-05 Reservar hora | RF-03 | Textos generales; límite de 180 días y de reservas pendientes | pgTAP `rf03`, integrales, E2E reserva |
| 6 | CU-06 Cambiar o cancelar hora | RF-04 | Textos generales en reprogramar y cancelar | pgTAP `rf04`, E2E |
| 7 | CU-07 Ficha clínica por especialidad | RF-06 | Ficha dinámica según el módulo, validación por lista blanca | pgTAP `rf06`, unitarias `rf06`, E2E ficha con IMC |
| 8 | CU-08 Registrar atención e historial | RF-05, RF-07 | Mediciones por atención; la cita debe ser de la misma paciente y profesional | pgTAP `rf05`, `rf07`, unitarias `rf07` |
| 9 | CU-09 Avisos por correo | RF-08 | Correos con la especialidad; dueño de la cita verificado antes de leer con la clave de servidor | pgTAP `rf08`, unitarias `rf08` (escape de HTML y asunto) |
| 10 | CU-10 Indicadores de la profesional | RF-09 | `/panel/indicadores`: agendadas, realizadas, inasistencia, cancelaciones, fichas completas | pgTAP `rf09`, unitarias `rf09`, E2E |
| 11 | CU-11 Derivar a una colega | Red de derivación | Tabla `derivaciones`, funciones `derivar_paciente` y `responder_derivacion`, pantallas y correos | pgTAP `cu11`, integrales, E2E derivación |
| 12 | CU-12 La profesional agenda a sus pacientes | RF-03 | `/panel/citas/nueva`: paciente que ya atiende o nueva (con o sin correo), prestación y bloque libre. Función `agendar_paciente` y columna `perfiles.registrado_por` | pgTAP `cu12`, unitarias `cu12`, integrales `cu12`, E2E `agendar` en escritorio y celular |
| 13 | CU-13 Registrar el pago al atender | Cobros | Previsión de la paciente (al reservar o en su cuenta), bonos que recibe la profesional, tabla `pagos`, `registrar_pago` (atendida + cobro en un toque) y cierre del día | pgTAP `cu13`, unitarias `cu13`, integrales, pentest, E2E cobros |
| 14 | CU-14 Mis ingresos | Cobros | `/panel/ingresos`: cobrado del mes por medio, boletas pendientes con acceso al SII, retención estimada (Ley 21.133), exportar a Excel (CSV) | unitarias `cu13`, E2E cobros |
| 15 | CU-15 Editar la semana tipo arrastrando | RF-05 | `/panel/horarios`: grilla semanal donde se crean, mueven y estiran franjas arrastrando (mouse, dedo y teclado), hora exacta, repetir una franja, copiar un día, deshacer y guardar todo junto con `guardar_semana` | pgTAP `cu15`, unitarias `cu15`, E2E `flujo` y `agendar` |
| 16 | CU-16 Plantillas de ficha clínica | RF-06 | `/panel/plantillas`: plantillas listas (una por especialidad más variantes: control prenatal, ginecología, psicología infanto-juvenil, nutrición deportiva), plantillas propias (copiar, duplicar, desde cero, borrar, elegir la que se usa) y editor para agregar, quitar, renombrar y ordenar campos de la ficha y de cada atención, y ocultar campos comunes. Tabla `plantillas_ficha` y función `activar_plantilla_ficha`. Quitar un campo nunca borra lo escrito: se muestra como "campo que ya no usas" | pgTAP `cu16`, unitarias `cu16`, integrales `cu16`, pentest, E2E `plantillas` con axe en escritorio y celular |
| 17 | CU-17 Elegir cómo boleteo (régimen tributario) | Cobros | Perfil: boleta de honorarios, empresa exenta o empresa con IVA; IVA por prestación; cada cobro guarda su régimen; Mis ingresos, cierre y Excel muestran bruto, IVA o retención y líquido. Fuentes en `docs/regimen-tributario.md` | pgTAP `cu17`, unitarias `cu17`, integración `pagos`, pentest, E2E `cobros` |
| 18 | CU-18 Agendas por lugar de atención | RF-05, RF-03 | Tabla `lugares` (dirección, comuna, cómo llegar; se archiva, no se borra). Cada franja y cada cita tiene lugar (FK compuesta con la profesional). Las franjas de lugares distintos no se cruzan. `horas_disponibles` y `horas_libres_panel` filtran por lugar; `agendar_desde_panel` recibe `p_lugar`. Pantallas: Horarios y lugares, elegir lugar al reservar, perfil público, agenda filtrada por lugar, nueva cita, cambiar hora, Mis citas, correos, Mis ingresos por lugar, buscador por comuna de cualquier lugar | pgTAP `cu16_lugares`, unitarias `cu16_lugares`, integrales `cu16_lugares`, pentest, E2E `lugares` en escritorio y celular |
| 18b | CU-18 Lugares desde Mi perfil, sin perder lo escrito | RF-05 | En "Dónde atiendes" de Mi perfil se agregan y editan lugares en un diálogo (misma tabla `lugares` y misma acción `guardarLugar` con `desde=perfil`, que no redirige). El formulario del perfil guarda un borrador en sessionStorage (por cuenta, vence en 24 h) y lo recupera al volver, con opción de descartar | unitarias `cu18_borrador_perfil`, integrales `cu18_lugares_desde_perfil`, E2E `perfil-lugares` con axe en escritorio y celular |

## Pruebas

| Nivel | Herramienta | Cantidad | Comando |
|---|---|---|---|
| Unitarias de base de datos, una por RF | pgTAP | 147 | `npm run test:db` |
| Unitarias de la aplicación, una por RF | Vitest | 120 | `npm test` |
| Integrales del sistema (Auth + API + funciones + RLS) | Vitest | 26 | `npm run test:integracion` |
| Pentest automatizado | Vitest contra la app y la API | 27 | `npm run test:seguridad` |
| E2E en navegador, escritorio y celular, con accesibilidad (axe, WCAG 2.1 AA) | Playwright | 30 | `npm run test:e2e` |

Todas necesitan Supabase local: `npx supabase start` y `npx supabase db reset`. La app se levanta sola en el puerto 3100 para E2E; el pentest necesita `npm run build && npx next start -p 3100`.

## Lo que queda fuera

- Medicina veterinaria: el modelo asume pacientes personas (RUT, edad).
- Anticipación del recordatorio configurable: el cron corre una vez al día.
- CAPTCHA en registro: necesita una cuenta externa (Turnstile o hCaptcha).
