-- CU-16: plantillas de ficha clínica (biblioteca propia, campos que se agregan y quitan)
begin;
\ir _ayuda.psql
select plan(16);

select pg_temp.profesional_lista('mat@t.cl') as pro \gset
select pg_temp.profesional_lista('psi@t.cl', 'psicologia') as psi \gset
select pg_temp.servicio_de(:'pro') as srv \gset
select pg_temp.usuario('a@t.cl', '{"rol":"paciente","nombre":"Ana"}') as ana \gset
select pg_temp.lunes('09:00') as l9 \gset

select pg_temp.como(:'ana');
select reservar_cita(:'srv', :'l9');
select throws_ok($$ insert into plantillas_ficha (profesional_id, nombre) values (auth.uid(), 'Mía') $$, '42501', null, 'una paciente no puede crear plantillas');

select pg_temp.como(:'pro');
select lives_ok($$ insert into plantillas_ficha (profesional_id, nombre, origen, campos_ficha) values (auth.uid(), 'Prenatal', 'matroneria-prenatal', '[{"clave":"fur","etiqueta":"FUR","tipo":"fecha"}]') $$,
  'la profesional crea su plantilla');
select throws_ok(format($$ insert into plantillas_ficha (profesional_id, nombre) values (%L, 'Ajena') $$, :'psi'), '42501', null, 'no puede crear plantillas a nombre de otra');
select throws_ok($$ insert into plantillas_ficha (profesional_id, nombre, campos_ficha) values (auth.uid(), 'Mala', '{"a":1}') $$, '23514', null, 'los campos deben ser una lista');
select throws_ok($$ insert into plantillas_ficha (profesional_id, nombre) values (auth.uid(), 'x') $$, '23514', null, 'el nombre necesita al menos dos letras');
select throws_ok(format($$ insert into plantillas_ficha (profesional_id, nombre, retirados) values (auth.uid(), 'Grande', %L) $$,
  (select jsonb_agg(jsonb_build_object('clave', 'c' || i, 'etiqueta', repeat('x', 400))) from generate_series(1, 190) i)), '23514', null, 'una plantilla no puede pesar más de 60 KB');

select id as p1 from plantillas_ficha where nombre = 'Prenatal' \gset
select lives_ok(format($$ select activar_plantilla_ficha(%L) $$, :'p1'), 'la activa');
select lives_ok($$ insert into plantillas_ficha (profesional_id, nombre) values (auth.uid(), 'Segunda') $$, 'crea otra');
select id as p2 from plantillas_ficha where nombre = 'Segunda' \gset
select lives_ok(format($$ select activar_plantilla_ficha(%L) $$, :'p2'), 'cambia de plantilla');
select is((select array_agg(nombre) from plantillas_ficha where activa), array['Segunda'], 'queda una sola activa');
select throws_ok(format($$ update plantillas_ficha set activa = true where id = %L $$, :'p1'), '23505', null, 'la base impide dos activas a la vez');
select lives_ok($$ select activar_plantilla_ficha(null) $$, 'vuelve a la predeterminada');
select throws_ok(format($$ update plantillas_ficha set profesional_id = %L where id = %L $$, :'psi', :'p1'), null, null, 'una plantilla no cambia de dueña');

select pg_temp.como(:'psi');
select is((select count(*)::int from plantillas_ficha), 0, 'otra profesional no ve plantillas ajenas');
select throws_ok(format($$ select activar_plantilla_ficha(%L) $$, :'p1'), 'P0001', 'Plantilla no encontrada', 'ni puede activarlas');

select pg_temp.como_anon();
select throws_ok($$ select count(*) from plantillas_ficha $$, '42501', null, 'anónimos no leen la tabla');

select * from finish();
rollback;
