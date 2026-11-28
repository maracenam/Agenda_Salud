-- CU-12: la profesional agenda citas para sus pacientes desde el panel
begin;
\ir _ayuda.psql
select plan(22);

select pg_temp.profesional_lista('mat@t.cl') as pro \gset
select pg_temp.servicio_de(:'pro') as srv \gset
select pg_temp.profesional_lista('otra@t.cl') as otra \gset
select pg_temp.servicio_de(:'otra') as srv_otra \gset
select pg_temp.usuario('ana@t.cl', '{"rol":"paciente","nombre":"Ana"}') as ana \gset
select pg_temp.usuario('berta@t.cl', '{"rol":"paciente","nombre":"Berta"}') as berta \gset
select pg_temp.usuario('carla@t.cl', '{"rol":"paciente","nombre":"Carla"}') as carla \gset
select pg_temp.usuario('dora@t.cl', '{"rol":"paciente","nombre":"Dora"}') as dora \gset
select pg_temp.usuario('extra@t.cl', '{"rol":"paciente","nombre":"Desconocida"}') as extra \gset
select pg_temp.lunes('09:00') as l9 \gset

-- Ana ya reservó una vez con la profesional; Carla la registró ella desde el panel.
select pg_temp.como(:'ana');
select lives_ok(format($$ select reservar_cita(%L, %L) $$, :'srv', :'l9'), 'Ana reserva en línea como siempre');
select pg_temp.como_admin();
update perfiles set registrado_por = :'pro' where id = :'carla';
insert into derivaciones (de_profesional, a_profesional, paciente_id, motivo) values (:'otra', :'pro', :'dora', 'Control prenatal');

select pg_temp.como(:'pro');
select ok(public.es_profesional(), 'actúa la profesional');
select lives_ok(format($$ select agendar_paciente(%L, %L, %L, 'Control') $$, :'ana', :'srv', (:'l9'::timestamptz + interval '1 hour')),
  'agenda a una paciente que ya atendió');
select is((select count(*)::int from citas where paciente_id = :'ana' and estado = 'confirmada'), 2, 'Ana queda con dos citas confirmadas');
select is((select motivo from citas where paciente_id = :'ana' and inicio = :'l9'::timestamptz + interval '1 hour'), 'Control', 'guarda el motivo');
select lives_ok(format($$ select agendar_paciente(%L, %L, %L) $$, :'carla', :'srv', (:'l9'::timestamptz + interval '2 hours')),
  'agenda a una paciente que ella registró, aunque no tenga citas');
select is((select nombre from perfiles where id = :'carla'), 'Carla', 've a la paciente que registró');
select lives_ok(format($$ select agendar_paciente(%L, %L, %L) $$, :'dora', :'srv', (:'l9'::timestamptz + interval '3 hours')),
  'agenda a una paciente que le derivaron');

-- Reglas de disponibilidad
select throws_ok(format($$ select agendar_paciente(%L, %L, %L) $$, :'ana', :'srv', :'l9'), 'P0001', 'Ese horario no está libre en tu agenda',
  'no agenda sobre otra cita');
select throws_ok(format($$ select agendar_paciente(%L, %L, %L) $$, :'ana', :'srv', (:'l9'::timestamptz + interval '15 minutes')), 'P0001',
  'Ese horario no está libre en tu agenda', 'ni en un bloque que se cruza');
select throws_ok(format($$ select agendar_paciente(%L, %L, %L) $$, :'ana', :'srv', (:'l9'::timestamptz + interval '6 hours')), 'P0001',
  'Ese horario no está libre en tu agenda', 'ni fuera de su horario de atención');
select pg_temp.como_admin();
insert into bloqueos (profesional_id, inicio, fin, motivo) values (:'pro', :'l9'::timestamptz + interval '3 hours 30 minutes', :'l9'::timestamptz + interval '4 hours', 'Trámite');
select pg_temp.como(:'pro');
select throws_ok(format($$ select agendar_paciente(%L, %L, %L) $$, :'ana', :'srv', (:'l9'::timestamptz + interval '3 hours 30 minutes')), 'P0001',
  'Ese horario no está libre en tu agenda', 'ni en un bloqueo');
select throws_ok(format($$ select agendar_paciente(%L, %L, %L) $$, :'ana', :'srv', now() - interval '1 hour'), 'P0001',
  'Elige una hora que no haya pasado', 'ni en el pasado');
select throws_ok(format($$ select agendar_paciente(%L, %L, %L) $$, :'ana', :'srv', now() + interval '200 days'), 'P0001',
  'Solo se puede agendar hasta 6 meses adelante', 'ni a más de 6 meses');

-- La paciente no puede quedar con dos citas a la misma hora (con otra profesional)
select pg_temp.como_admin();
insert into citas (profesional_id, paciente_id, servicio_id, inicio, fin)
values (:'otra', :'ana', :'srv_otra', :'l9'::timestamptz + interval '2 hours 30 minutes', :'l9'::timestamptz + interval '3 hours');
select pg_temp.como(:'pro');
select throws_ok(format($$ select agendar_paciente(%L, %L, %L) $$, :'ana', :'srv', (:'l9'::timestamptz + interval '2 hours 30 minutes')), 'P0001',
  'Tu paciente ya tiene otra cita a esa hora', 'avisa si la paciente ya tiene otra cita a esa hora');

-- Seguridad: solo sus pacientes, sus prestaciones y con rol profesional
select throws_ok(format($$ select agendar_paciente(%L, %L, %L) $$, :'berta', :'srv', (:'l9'::timestamptz + interval '30 minutes')), 'P0001',
  'Paciente no encontrada', 'no agenda a una usuaria que no es su paciente');
select is((select count(*)::int from perfiles where id = :'extra'), 0, 'no ve perfiles de personas que no son sus pacientes');
select throws_ok(format($$ select agendar_paciente(%L, %L, %L) $$, :'pro', :'srv', (:'l9'::timestamptz + interval '30 minutes')), 'P0001',
  'Paciente no encontrada', 'no se agenda a sí misma');
select throws_ok(format($$ select agendar_paciente(%L, %L, %L) $$, :'ana', :'srv_otra', (:'l9'::timestamptz + interval '30 minutes')), 'P0001',
  'Elige una de tus prestaciones activas', 'no usa la prestación de otra profesional');
select throws_ok($$ update perfiles set registrado_por = auth.uid() where id = (select id from perfiles where nombre = 'Desconocida') $$,
  '42501', null, 'la API no puede marcarse como registradora de una paciente');

select pg_temp.como(:'ana');
select throws_ok(format($$ select agendar_paciente(%L, %L, %L) $$, :'ana', :'srv', (:'l9'::timestamptz + interval '30 minutes')), 'P0001',
  'Solo una profesional puede agendar pacientes', 'una paciente no puede usar la función');

select pg_temp.como_anon();
select throws_ok(format($$ select agendar_paciente(%L, %L, %L) $$, :'ana', :'srv', (:'l9'::timestamptz + interval '30 minutes')), '42501', null,
  'sin sesión no se puede agendar');

select * from finish();
rollback;
