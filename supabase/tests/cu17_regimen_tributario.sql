-- CU-17 régimen tributario: cada cobro guarda cómo boleteaba la profesional
begin;
\ir _ayuda.psql
select plan(21);

select pg_temp.profesional_lista('mat@t.cl') as pro \gset
select pg_temp.profesional_lista('otra@t.cl') as otra \gset
select pg_temp.servicio_de(:'pro') as srv \gset
select pg_temp.usuario('a@t.cl', '{"rol":"paciente","nombre":"Ana"}') as ana \gset
select pg_temp.usuario('b@t.cl', '{"rol":"paciente","nombre":"Bea"}') as bea \gset
select pg_temp.lunes('09:00') as l9 \gset

-- Una segunda prestación que lleva IVA aunque la empresa sea exenta
insert into servicios (profesional_id, nombre, duracion_min, precio, tratamiento_iva) values (:'pro', 'Ecografía estética', 30, 119000, 'afecto')
returning id as srv_iva \gset
select throws_ok(format($$ update servicios set tratamiento_iva = 'otro' where id = %L $$, :'srv'), '23514', null, 'el IVA por prestación solo acepta exento o afecto');

select pg_temp.como(:'ana');
select id as c1 from reservar_cita(:'srv', :'l9') \gset
select id as c2 from reservar_cita(:'srv', (:'l9'::timestamptz + interval '1 hour')) \gset
select id as c3 from reservar_cita(:'srv_iva', (:'l9'::timestamptz + interval '2 hours')) \gset
select pg_temp.como(:'bea');
select id as c4 from reservar_cita(:'srv', (:'l9'::timestamptz + interval '3 hours')) \gset
select pg_temp.como_admin();
update citas set inicio = inicio - interval '30 days', fin = fin - interval '30 days' where id in (:'c1', :'c2', :'c3', :'c4');

-- Sin elegir: honorarios
select pg_temp.como(:'pro');
select is((select count(*)::int from datos_tributarios), 0, 'al comienzo no hay régimen guardado');
select registrar_pago(:'c1', 'transferencia', 20000);
select is((select regimen::text from pagos where cita_id = :'c1'), 'honorarios', 'sin régimen elegido el cobro es honorarios');
select ok(not (select afecto_iva from pagos where cita_id = :'c1'), 'honorarios nunca lleva IVA');

-- Elige empresa exenta
select lives_ok($$ insert into datos_tributarios (profesional_id, regimen) values (auth.uid(), 'exento') $$, 'la profesional elige su régimen');
select registrar_pago(:'c2', 'transferencia', 20000);
select is((select regimen::text from pagos where cita_id = :'c2'), 'exento', 'el cobro nuevo toma el régimen del perfil');
select ok(not (select afecto_iva from pagos where cita_id = :'c2'), 'prestación sin indicación en empresa exenta: sin IVA');
select registrar_pago(:'c3', 'tarjeta', 119000);
select ok((select afecto_iva from pagos where cita_id = :'c3'), 'la prestación marcada afecta lleva IVA aunque la empresa sea exenta');
select is((select regimen::text from pagos where cita_id = :'c1'), 'honorarios', 'cambiar el perfil no reescribe cobros anteriores');

-- Corregir el cobro no cambia el régimen guardado
update datos_tributarios set regimen = 'afecto' where profesional_id = auth.uid();
select registrar_pago(:'c2', 'efectivo', 25000);
select is((select regimen::text from pagos where cita_id = :'c2'), 'exento', 'corregir un cobro conserva su régimen');

-- Reaplicar al mes: solo lo que no tiene boleta
select marcar_boletas(array(select id from pagos where cita_id = :'c1'), true, '5');
select is(reaplicar_regimen(now() - interval '60 days'), 2, 'reaplica a los cobros sin boleta');
select is((select regimen::text from pagos where cita_id = :'c2'), 'afecto', 'el cobro sin boleta toma el régimen nuevo');
select ok((select afecto_iva from pagos where cita_id = :'c2'), 'con empresa afecta la prestación sin indicación lleva IVA');
select is((select regimen::text from pagos where cita_id = :'c1'), 'honorarios', 'lo ya boleteado no cambia');
select throws_ok($$ select reaplicar_regimen(now() - interval '5 years') $$, 'P0001', 'Fecha no válida', 'no reescribe años atrás');

select throws_ok(format($$ update datos_tributarios set profesional_id = %L where profesional_id = auth.uid() $$, :'otra'), '42501', null, 'no se puede pasar el régimen a nombre de otra');

-- No se puede saltar la regla por la tabla
select throws_ok(format($$ update pagos set regimen = 'exento' where cita_id = %L $$, :'c4'), '42501', null, 'el régimen de un cobro no se edita directo');

-- Aislamiento
select pg_temp.como(:'otra');
select is((select count(*)::int from datos_tributarios), 0, 'otra profesional no ve mi régimen');
select throws_ok(format($$ insert into datos_tributarios (profesional_id, regimen) values (%L, 'afecto') $$, :'pro'), '42501', null, 'ni lo puede crear a mi nombre');
select is(reaplicar_regimen(now() - interval '60 days'), 0, 'ni reaplicar sobre mis cobros');
select pg_temp.como_anon();
select throws_ok($$ select count(*) from datos_tributarios $$, '42501', null, 'sin sesión no hay acceso al régimen');

select * from finish();
rollback;
