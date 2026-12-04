-- CU-16: agendas por lugar de atención (un lugar por sede, cada uno con sus franjas)
begin;
\ir _ayuda.psql
select plan(43);

select pg_temp.profesional_lista('mat@t.cl') as pro \gset
select pg_temp.servicio_de(:'pro') as srv \gset
select pg_temp.profesional_lista('otra@t.cl') as otra \gset
select pg_temp.usuario('ana@t.cl', '{"rol":"paciente","nombre":"Ana"}') as ana \gset
select pg_temp.usuario('bea@t.cl', '{"rol":"paciente","nombre":"Bea"}') as bea \gset
select pg_temp.lunes('09:00') as l9 \gset
select (pg_temp.lunes('09:00')::date + 2) as miercoles \gset

-- Lugar inicial ------------------------------------------------------------------------------
select is((select count(*)::int from lugares where profesional_id = :'pro'), 1, 'toda profesional nueva parte con un lugar');
select is((select nombre from lugares where profesional_id = :'pro'), 'Mi consulta', 'el lugar inicial se llama "Mi consulta"');
select is((select count(*)::int from horarios h join lugares l on l.id = h.lugar_id where h.profesional_id = :'pro'), 1,
  'una franja sin lugar queda en el lugar principal');
select lugar_principal(:'pro') as lugar_a \gset

-- Crear y editar lugares (la profesional, por la API) ------------------------------------------
select pg_temp.como(:'pro');
select lives_ok($$ update lugares set nombre = '  Centro   Médico Norte ', direccion = 'Av. Norte 100', comuna = 'Recoleta' where nombre = 'Mi consulta' $$,
  'edita su lugar');
select is((select nombre from lugares where id = :'lugar_a'), 'Centro Médico Norte', 'el nombre se limpia de espacios');
select is((select comuna from profesionales where id = :'pro'), 'Recoleta', 'la comuna del perfil sigue al lugar principal');
select lives_ok(format($$ insert into lugares (profesional_id, nombre, direccion, comuna) values (%L, 'Consulta Ñuñoa', 'Irarrázaval 2000', 'Ñuñoa') $$, :'pro'),
  'agrega un segundo lugar');
select id as lugar_b from lugares where profesional_id = :'pro' and nombre = 'Consulta Ñuñoa' \gset
select isnt((select color from lugares where id = :'lugar_b'), (select color from lugares where id = :'lugar_a'), 'cada lugar recibe otro color');
select throws_ok(format($$ insert into lugares (profesional_id, nombre) values (%L, 'consulta ñuñoa') $$, :'pro'), '23505', null,
  'no repite el nombre de un lugar activo');
select throws_ok(format($$ insert into lugares (profesional_id, nombre) values (%L, 'Ajeno') $$, :'otra'), '42501', null,
  'no crea lugares a nombre de otra profesional');
select throws_ok(format($$ insert into lugares (profesional_id, nombre, color) values (%L, 'Color', 3) $$, :'pro'), '42501', null,
  'el color lo asigna la base');
select throws_ok(format($$ update lugares set profesional_id = %L where id = %L $$, :'otra', :'lugar_b'), '42501', null,
  'un lugar no cambia de dueña');
select throws_ok(format($$ delete from lugares where id = %L $$, :'lugar_b'), '42501', null, 'un lugar no se borra, se archiva');
select throws_ok(format($$ insert into lugares (profesional_id, nombre) values (%L, %L) $$, :'pro', repeat('x', 61)), '23514', null,
  'el nombre tiene un largo máximo');

-- Semana tipo con franjas en dos lugares ------------------------------------------------------
select is(guardar_semana(format('[
  {"dia_semana":1,"hora_inicio":"09:00","hora_fin":"13:00","lugar_id":"%s"},
  {"dia_semana":1,"hora_inicio":"15:00","hora_fin":"18:00","lugar_id":"%s"},
  {"dia_semana":3,"hora_inicio":"10:00","hora_fin":"14:00","lugar_id":"%s"}]', :'lugar_a', :'lugar_b', :'lugar_b')::jsonb), 3,
  'guarda franjas de dos lugares');
select is((select count(*)::int from horarios where lugar_id = :'lugar_b'), 2, 'el segundo lugar tiene sus franjas');
select throws_ok(format($$ select guardar_semana('[
  {"dia_semana":1,"hora_inicio":"09:00","hora_fin":"13:00","lugar_id":"%s"},
  {"dia_semana":1,"hora_inicio":"12:00","hora_fin":"16:00","lugar_id":"%s"}]'::jsonb) $$, :'lugar_a', :'lugar_b'), 'P0001',
  'Hay dos franjas del mismo día que se cruzan', 'no se cruzan franjas de lugares distintos el mismo día');
select is((select count(*)::int from horarios where profesional_id = :'pro'), 3, 'un error no deja la semana a medias');
select pg_temp.como_admin();
select lugar_principal(:'otra') as lugar_otra \gset
select pg_temp.como(:'pro');
select throws_ok(format($$ select guardar_semana('[{"dia_semana":2,"hora_inicio":"09:00","hora_fin":"10:00","lugar_id":"%s"}]'::jsonb) $$, :'lugar_otra'),
  'P0001', 'Ese lugar de atención no está disponible', 'no usa el lugar de otra profesional');
select throws_ok($$ select guardar_semana('[{"dia_semana":2,"hora_inicio":"09:00","hora_fin":"10:00","lugar_id":"x; drop"}]'::jsonb) $$,
  'P0001', 'Una franja tiene un lugar no válido', 'rechaza un lugar mal formado');
select throws_ok(format($$ insert into horarios (profesional_id, dia_semana, hora_inicio, hora_fin, lugar_id) values (%L, 5, '09:00', '10:00', %L) $$, :'pro', :'lugar_otra'),
  'P0001', 'Ese lugar de atención no está disponible', 'tampoco por la API directa');

-- Horas por lugar y reserva -----------------------------------------------------------------------
select pg_temp.como_anon();
select is((select count(*)::int from lugares where profesional_id = :'pro'), 2, 'cualquiera ve los lugares de una profesional publicada');
select is((select count(*)::int from horas_disponibles(:'srv', :'l9'::date)), 14, 'el lunes hay horas en los dos lugares (8 + 6)');
select is((select count(*)::int from horas_disponibles(:'srv', :'l9'::date, :'lugar_b')), 6, 'se filtran por lugar');
select ok((select bool_and(lugar_id = :'lugar_b') from horas_disponibles(:'srv', :'l9'::date, :'lugar_b')), 'cada hora dice su lugar');
select is((select count(*)::int from horas_disponibles(:'srv', :'miercoles'::date, :'lugar_a')), 0, 'el miércoles no atiende en el primer lugar');

select pg_temp.como(:'ana');
select lives_ok(format($$ select reservar_cita(%L, %L) $$, :'srv', (:'l9'::timestamptz + interval '6 hours')), 'Ana reserva a las 15:00');
select is((select lugar_id from citas where paciente_id = :'ana'), :'lugar_b'::uuid, 'la cita queda en el lugar de su franja');
select is((select nombre from lugares l join citas c on c.lugar_id = l.id where c.paciente_id = :'ana'), 'Consulta Ñuñoa', 'la paciente ve el lugar de su cita');
select is((select count(*)::int from horas_disponibles(:'srv', :'l9'::date)), 13, 'la hora tomada desaparece de todos los lugares');

-- Cambiar la hora a otra franja cambia el lugar
select id as cita_ana from citas where paciente_id = :'ana' \gset
select lives_ok(format($$ select reprogramar_cita(%L, %L) $$, :'cita_ana', :'l9'), 'Ana cambia su hora a las 09:00');
select is((select lugar_id from citas where id = :'cita_ana'), :'lugar_a'::uuid, 'la cita sigue a la franja de su nuevo lugar');

-- Agendar desde el panel con hora libre en un lugar elegido -----------------------------------
select pg_temp.como(:'pro');
select lives_ok(format($$ select agendar_desde_panel(%L, %L, %L, p_hora_libre => true, p_lugar => %L) $$,
  :'ana', (:'miercoles'::date + time '18:00')::timestamp at time zone 'America/Santiago', :'srv', :'lugar_a'),
  'agenda una hora libre en el lugar que elige');
select is((select lugar_id from citas where paciente_id = :'ana' and inicio = (:'miercoles'::date + time '18:00')::timestamp at time zone 'America/Santiago'),
  :'lugar_a'::uuid, 'la hora libre queda en el lugar elegido');
select throws_ok(format($$ select agendar_desde_panel(%L, %L, %L, p_lugar => %L) $$, :'ana', (:'l9'::timestamptz + interval '1 hour'), :'srv', :'lugar_b'),
  'P0001', 'Esa hora es de otro lugar de atención', 'una hora del horario no se agenda en otro lugar');
select throws_ok(format($$ select agendar_desde_panel(%L, %L, %L, p_hora_libre => true, p_lugar => %L) $$,
  :'ana', (:'miercoles'::date + time '19:00')::timestamp at time zone 'America/Santiago', :'srv', :'lugar_otra'),
  'P0001', 'Elige uno de tus lugares de atención', 'no agenda en el lugar de otra profesional');
select throws_ok(format($$ select agendar_desde_panel(%L, %L, %L, p_hora_libre => true, p_lugar => %L) $$,
  :'ana', :'l9', :'srv', :'lugar_b'),
  'P0001', 'Esa hora choca con otra cita de tu agenda', 'una hora libre en otro lugar tampoco pisa una cita');

-- Archivar ----------------------------------------------------------------------------------------
select throws_ok(format($$ update lugares set activo = false where id = %L $$, :'lugar_b'), 'P0001',
  'Este lugar tiene franjas en tu semana tipo. Quítalas o pásalas a otro lugar antes de archivarlo.', 'no archiva un lugar con franjas');
select lives_ok(format($$ select guardar_semana('[{"dia_semana":1,"hora_inicio":"09:00","hora_fin":"13:00","lugar_id":"%s"}]'::jsonb) $$, :'lugar_b'),
  'mueve su semana al segundo lugar');
select throws_ok(format($$ update lugares set activo = false where id = %L $$, :'lugar_a'), 'P0001',
  'Tienes 2 citas próximas en este lugar. Cámbialas o cancélalas antes de archivarlo.', 'no archiva un lugar con citas próximas');
select pg_temp.como_admin();
update citas set estado = 'cancelada' where lugar_id = :'lugar_a';
select pg_temp.como(:'pro');
select lives_ok(format($$ update lugares set activo = false where id = %L $$, :'lugar_a'), 'archiva un lugar sin franjas ni citas próximas');
select throws_ok(format($$ update lugares set activo = false where id = %L $$, :'lugar_b'), 'P0001',
  'Este lugar tiene franjas en tu semana tipo. Quítalas o pásalas a otro lugar antes de archivarlo.', 'el último lugar con franjas tampoco');
select pg_temp.como_anon();
select is((select count(*)::int from lugares where profesional_id = :'pro'), 1, 'un lugar archivado no se publica');

select * from finish();
rollback;
