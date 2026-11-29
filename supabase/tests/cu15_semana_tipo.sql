-- CU-15: la profesional edita su semana tipo arrastrando y la guarda completa de una vez
begin;
\ir _ayuda.psql
select plan(10);

select pg_temp.profesional_lista('mat@t.cl') as pro \gset
select pg_temp.profesional_lista('otra@t.cl') as otra \gset
select pg_temp.usuario('ana@t.cl', '{"rol":"paciente","nombre":"Ana"}') as ana \gset

select pg_temp.como(:'pro');
select is(guardar_semana('[
  {"dia_semana":1,"hora_inicio":"09:00","hora_fin":"13:00"},
  {"dia_semana":1,"hora_inicio":"13:00","hora_fin":"17:30"},
  {"dia_semana":3,"hora_inicio":"10:00","hora_fin":"14:00"}]'::jsonb), 3, 'guarda la semana completa');
select is((select count(*)::int from horarios where profesional_id = :'pro'), 3, 'la semana anterior se reemplaza');
select is((select hora_fin from horarios where profesional_id = :'pro' and dia_semana = 1 order by hora_inicio desc limit 1), '17:30'::time,
  'franjas pegadas el mismo día no chocan');

-- Mover una franja al hueco que deja otra funciona en una sola pasada
select lives_ok($$ select guardar_semana('[
  {"dia_semana":1,"hora_inicio":"13:00","hora_fin":"17:30"},
  {"dia_semana":1,"hora_inicio":"08:00","hora_fin":"12:00"}]'::jsonb) $$, 'reordena franjas del mismo día');

select throws_ok($$ select guardar_semana('[
  {"dia_semana":2,"hora_inicio":"09:00","hora_fin":"13:00"},
  {"dia_semana":2,"hora_inicio":"12:00","hora_fin":"15:00"}]'::jsonb) $$, 'P0001', 'Hay dos franjas del mismo día que se cruzan', 'rechaza franjas que se cruzan');
select is((select count(*)::int from horarios where profesional_id = :'pro'), 2, 'un error no deja la semana a medias');
select throws_ok($$ select guardar_semana('[{"dia_semana":2,"hora_inicio":"13:00","hora_fin":"09:00"}]'::jsonb) $$, 'P0001',
  'Una franja termina antes de empezar', 'rechaza una franja al revés');

select is((select count(*)::int from horarios where profesional_id = :'otra'), 1, 'no toca los horarios de otra profesional');

select pg_temp.como(:'ana');
select throws_ok($$ select guardar_semana('[]'::jsonb) $$, '42501', 'No tienes permiso para hacer esto', 'una paciente no puede');

select pg_temp.como_anon();
select throws_ok($$ select guardar_semana('[]'::jsonb) $$, '42501', null, 'sin sesión no se puede');

select * from finish();
rollback;
