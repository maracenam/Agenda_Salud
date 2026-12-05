# Prueba como usuaria y usuario (5-dic-2026)

Recorrido de punta a punta en el navegador, como lo haría una profesional nueva y una paciente, en escritorio (1440 px) y celular (390 px), contra Supabase local con la base vacía. Se probó sobre `claude/mvp-matronas` más la Ley 20.584 (PR #17, borrador). El PR #18 (lugares desde Mi perfil) estaba recién abierto y no se incluyó.

Personas de la prueba: Carolina (matrona), Andrea (psicóloga), Javiera (paciente que reserva sola), Daniela (paciente que agenda la matrona) y Pedro (pareja autorizado a ver la ficha).

Antes de empezar, la suite E2E existente pasaba completa (42 de 42, 8 omitidas por diseño). No hubo errores de consola, respuestas 5xx ni desbordes horizontales en ninguna de las 22 pantallas revisadas en los dos anchos.

## Lo que falla, por gravedad

### Alta (arreglado en este PR)

1. **El perfil no se guardaba si marcabas "Publicar" antes de tener prestación y horario.** Es justo lo primero que hace una profesional nueva. Salía el aviso "Para publicar necesitas...", el formulario seguía mostrando lo escrito y parecía guardado, pero al recargar el título, el registro SIS, la presentación y el régimen tributario estaban vacíos. Ahora se guarda todo, queda sin publicar y el aviso lo dice. Captura `03-perfil-publicar-sin-nada-1440.png`.
2. **Cancelar una cita era un solo toque, sin confirmación**, en Mis citas (paciente) y en la agenda del panel. No se puede deshacer y manda email. Ahora el primer toque abre "¿Cancelar esta hora? No se puede deshacer..." con un botón "Sí, cancelar la hora". Funciona sin JavaScript, igual que "Borrar" en Plantillas. Capturas `60-...-390.png` y `61-...-1440.png`.

### Media

3. **La hora elegida se perdía al ingresar o crear cuenta (arreglado).** La paciente sin sesión elige día y hora, toca "Confirmar reserva", pasa por Ingresar o Crear cuenta y vuelve al día correcto, pero sin la hora marcada. Ahora la hora sigue marcada. El motivo escrito se sigue perdiendo: no se pasa por la URL porque es un dato de salud.
4. **Los feriados se pueden reservar.** El 8 y el 25 de diciembre aparecen con todas las horas libres. Hoy la profesional tiene que bloquearlos a mano en "Vacaciones y días bloqueados". Propuesta: bloquear los feriados legales de Chile por defecto, con opción de atender igual.
5. **No hay reserva sin cuenta.** Para confirmar siempre hay que crear una cuenta. La memoria del proyecto lo listaba como diferenciador propuesto frente a FIMEL. Es una decisión de producto, no un error.

### Baja

6. Nueva cita en un día pasado (solo llegando por URL): dice "No quedan horas libres, escribe la hora que acordaste", deja llenar todo y recién al final responde "Elige una hora que no haya pasado". Tampoco se puede registrar a una paciente que ya se atendió hoy sin hora previa.
7. El teléfono que se da al registrarse no se precarga como "Teléfono de la consulta".
8. La paciente ve el lugar como "Mi consulta, Av. ...": el nombre por defecto está pensado para la profesional. Mejor "Consulta" o pedir el nombre al crear el lugar.
9. Página pública y buscador: "Matrona o matrón, Matrona, Universidad de Chile" repite la profesión cuando el título ya la dice.
10. Buscador: "desde $35.000" cuando la otra prestación no tiene precio. Puede leerse como que todo cuesta eso o más.
11. Derivación aceptada: la tarjeta no tiene botón "Agendar", y la paciente no aparece en Pacientes de quien la recibió hasta tener una cita (sí aparece en el buscador de Nueva cita).
12. El motivo que escribió la paciente al reservar no se precarga en "Registrar atención".
13. En la agenda, la previsión sin informar aparece como "Sin informar" a secas, sin decir que es la previsión.
14. Ley 20.584 (PR #17): el registro de accesos anota cada carga de página, así que una sola consulta deja 6 a 8 líneas "Abrió la ficha" en el mismo minuto. Es correcto legalmente, pero cuesta leerlo. Propuesta: agrupar aperturas seguidas de la misma persona.
15. Ley 20.584: quien abre la invitación sin cuenta cae en "Ingresar" sin ningún texto que diga que lo invitaron a ver una ficha.
16. El pie de página muestra "Crear mi agenda" e "Ingresar al panel" a una paciente que ya tiene la sesión iniciada.
17. La página 404 de una ficha dice "puede que la o el profesional ya no publique su agenda", un texto pensado para perfiles públicos.

## Lo que funcionó bien

- Registro de profesional y paciente, con la política de contraseñas.
- Prestaciones rápidas y personalizadas, horarios con copia de lunes a viernes, y el lugar con dirección.
- Publicar y aparecer en el buscador por especialidad.
- Reservar, reprogramar (respeta las horas de aviso, también en la base) y cancelar. Las horas tomadas desaparecen para otras prestaciones que se cruzan.
- Agenda por día y por semana (la cita cancelada se ve tachada), nueva cita con paciente nueva y RUT.
- Cierre de una cita pasada con cobro, Mis ingresos con retención de honorarios 2026 (15,25%) y boletas pendientes.
- Ficha de matronería: la edad gestacional y la fecha probable de parto calculadas desde la FUR son correctas (12+0 semanas y 19-jun-2027).
- Derivación a psicología con resumen compartido, aceptación, y la paciente la ve en Mis citas.
- Indicadores del mes.
- Ley 20.584: la paciente ve su ficha, autoriza a un tercero, el tercero crea su cuenta desde la invitación, la ve en solo lectura, y al quitarle el permiso recibe 404.

## Pruebas que se agregaron

`tests/e2e/usuario.spec.ts` recorre como usuarias los tres arreglos en escritorio y celular: publicar sin requisitos conserva el perfil, la hora sigue marcada después de crear la cuenta, y cancelar pide confirmación en Mis citas y en el panel, sin desbordar en el celular.
