-- Ley 20.584: acceso a la ficha solo para la profesional tratante, la paciente titular y
-- un tercero que ella autorice. Cada apertura queda registrada.
begin;
\ir _ayuda.psql
select plan(40);

select pg_temp.profesional_lista('mat@t.cl') as mat \gset
select pg_temp.profesional_lista('psi@t.cl', 'psicologia') as psi \gset
select pg_temp.usuario('a@t.cl', '{"rol":"paciente","nombre":"Ana"}') as ana \gset
select pg_temp.usuario('b@t.cl', '{"rol":"paciente","nombre":"Berta"}') as berta \gset
select pg_temp.usuario('carla@t.cl', '{"rol":"paciente","nombre":"Carla"}') as carla \gset
select pg_temp.usuario('dani@t.cl', '{"rol":"paciente","nombre":"Dani"}') as dani \gset
select pg_temp.lunes('09:00') as l9 \gset
select pg_temp.lunes('10:00') as l10 \gset

select pg_temp.como(:'ana');
select reservar_cita(pg_temp.servicio_de(:'mat'), :'l9');
select reservar_cita(pg_temp.servicio_de(:'psi'), :'l10');

select pg_temp.como(:'mat');
insert into fichas (profesional_id, paciente_id, diagnostico) values (auth.uid(), :'ana', 'Embarazo 12 sem');
insert into atenciones (ficha_id, profesional_id, paciente_id, motivo, notas)
  select id, auth.uid(), :'ana', 'Control', 'Todo bien' from fichas;
select pg_temp.como(:'psi');
insert into fichas (profesional_id, paciente_id, diagnostico) values (auth.uid(), :'ana', 'Ansiedad');

select pg_temp.como_admin();
select id as ficha_mat from fichas where profesional_id = :'mat' \gset
select id as ficha_psi from fichas where profesional_id = :'psi' \gset

-- La titular -------------------------------------------------------------------------
select pg_temp.como(:'ana');
select is((select count(*)::int from fichas), 0, 'la paciente no lee fichas directo por la API');
select is((select count(*)::int from fichas_visibles() where como = 'titular'), 2, 'la paciente ve la lista de sus dos fichas');
select is(abrir_ficha(:'ficha_mat')->>'como', 'titular', 'la paciente abre su ficha como titular');
select is(jsonb_array_length(abrir_ficha(:'ficha_mat')->'atenciones'), 1, 'y ve su historial de atenciones');
select is((select count(*)::int from accesos_ficha() where como = 'titular' and accion = 'lectura'), 2, 'cada apertura de la titular queda registrada');

-- Nadie más ------------------------------------------------------------------------------
select pg_temp.como(:'berta');
select throws_ok(format('select abrir_ficha(%L)', :'ficha_mat'), 'P0001', 'Ficha no encontrada', 'otra paciente no abre la ficha');
select is((select count(*)::int from fichas_visibles()), 0, 'ni la ve en su lista');
select throws_ok(format('select * from accesos_ficha(%L)', :'ana'), 'P0001', 'Paciente no encontrada', 'ni lee su registro de accesos');
select pg_temp.como(:'psi');
select throws_ok(format('select abrir_ficha(%L)', :'ficha_mat'), 'P0001', 'Ficha no encontrada', 'otra profesional tratante no abre la ficha de su colega');
select pg_temp.como_anon();
select throws_ok(format('select abrir_ficha(%L)', :'ficha_mat'), '42501', null, 'sin sesión no hay acceso');

-- Autorizar a un tercero -----------------------------------------------------------------
select pg_temp.como(:'ana');
select throws_ok($$ insert into autorizaciones_ficha (paciente_id, nombre, email, token_hash) values (auth.uid(), 'X', 'x@t.cl', 'x') $$, '42501', null, 'las autorizaciones no se insertan directo');
select throws_ok($$ select autorizar_tercero('Yo', 'A@t.cl') $$, 'P0001', 'Ese es tu propio correo', 'no se autoriza a sí misma');
select throws_ok(format('select autorizar_tercero(%L, %L, null, %L)', 'Carla', 'carla@t.cl', :'berta'), 'P0001', 'No tienes ficha con esa profesional', 'el alcance debe ser una profesional que la atiende');
select autorizar_tercero('Carla', 'Carla@T.cl', 'Hija', :'mat')->>'token' as token \gset
select throws_ok($$ select token_hash from autorizaciones_ficha $$, '42501', null, 'el hash del enlace no se puede leer');
select is((select email from autorizaciones_ficha), 'carla@t.cl', 'la paciente ve su autorización');

select pg_temp.como(:'carla');
select throws_ok(format('select abrir_ficha(%L)', :'ficha_mat'), 'P0001', 'Ficha no encontrada', 'antes de aceptar, el tercero no ve nada');
select pg_temp.como(:'dani');
select throws_like(format('select aceptar_autorizacion(%L)', :'token'), 'Esta invitación es para otro correo%', 'el enlace no sirve desde otra cuenta');
select pg_temp.como(:'carla');
select throws_ok($$ select aceptar_autorizacion('falso') $$, 'P0001', 'Esta invitación no existe o ya no está vigente', 'un enlace inventado no sirve');
select is(aceptar_autorizacion(:'token')->>'paciente', 'Ana', 'el tercero acepta con su cuenta');
select is((select count(*)::int from autorizaciones_ficha), 0, 'el tercero no lee la tabla de autorizaciones');
select is((select count(*)::int from fichas_visibles() where como = 'tercero'), 1, 've solo la ficha que le autorizaron');
select is(abrir_ficha(:'ficha_mat')->>'como', 'tercero', 'abre esa ficha como tercero');
select throws_ok(format('select abrir_ficha(%L)', :'ficha_psi'), 'P0001', 'Ficha no encontrada', 'pero no la de la otra profesional');

-- Registro de accesos ---------------------------------------------------------------------
select pg_temp.como(:'mat');
select registrar_lectura_ficha(:'ana');
select is((select count(*)::int from accesos_ficha(:'ana') where como = 'tercero' and actor_nombre = 'Carla'), 1, 'la profesional ve que el tercero abrió su ficha');
select is((select count(*)::int from accesos_ficha(:'ana') where ficha_id = :'ficha_psi'), 0, 'y no ve accesos a la ficha de su colega');
select is((select count(*)::int from accesos_ficha(:'ana') where como = 'profesional' and accion = 'lectura' and ficha_id = :'ficha_mat'), 1, 'su propia apertura queda con la ficha exacta');

select pg_temp.como(:'ana');
select ok(exists (select 1 from accesos_ficha() where accion = 'autorizar' and detalle = 'Carla'), 'la paciente ve en el registro el permiso que dio');

-- Revocar -------------------------------------------------------------------------------------
select lives_ok(format('select revocar_autorizacion(%L)', (select id from autorizaciones_ficha)), 'la paciente quita el permiso');
select pg_temp.como(:'carla');
select throws_ok(format('select abrir_ficha(%L)', :'ficha_mat'), 'P0001', 'Ficha no encontrada', 'y el tercero pierde el acceso de inmediato');

-- Resumen de derivación (Ley 20.584): la colega lo ve solo con permiso de la paciente -------
select pg_temp.como_admin();
select pg_temp.profesional_lista('nut@t.cl', 'nutricion') as nut \gset
select pg_temp.como(:'mat');
select (derivar_paciente(:'ana', :'nut', 'Diabetes gestacional', 'G1P0, 14 semanas')).id as der \gset
select pg_temp.como(:'nut');
select throws_ok($$ select resumen from derivaciones $$, '42501', null, 'el texto del resumen no se lee por la API');
select is((select con_resumen from derivaciones), true, 'la colega sabe que hay un resumen');
select is(resumen_derivacion(:'der'), null, 'pero no lo ve sin permiso de la paciente');
select throws_ok(format('select responder_resumen_derivacion(%L, true)', :'der'), 'P0001', 'Derivación no encontrada', 'ni puede autorizárselo ella misma');
select pg_temp.como(:'ana');
select is(resumen_derivacion(:'der'), 'G1P0, 14 semanas', 'la paciente lee el resumen antes de decidir');
select lives_ok(format('select responder_resumen_derivacion(%L, true)', :'der'), 'la paciente lo autoriza');
select pg_temp.como(:'nut');
select is(resumen_derivacion(:'der'), 'G1P0, 14 semanas', 'ahora la colega lo ve');
select pg_temp.como(:'mat');
select ok(exists (select 1 from accesos_ficha(:'ana') where accion = 'lectura_resumen' and como = 'colega'), 'quien derivó ve en el registro que la colega leyó el resumen');
select pg_temp.como(:'ana');
select ok(exists (select 1 from accesos_ficha() where accion = 'autorizar_resumen'), 'y la paciente ve su permiso en el registro');
select pg_temp.como(:'mat');
select (derivar_paciente(:'ana', :'psi', 'Ansiedad', 'Resumen privado')).id as der2 \gset
select pg_temp.como(:'ana');
select lives_ok(format('select responder_resumen_derivacion(%L, false)', :'der2'), 'la paciente puede no compartirlo');
select pg_temp.como(:'psi');
select is(resumen_derivacion(:'der2'), null, 'y la colega nunca lo ve');

select * from finish();
rollback;
