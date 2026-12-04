-- CU-16 Régimen tributario: cómo boletea la profesional, para que "Mis ingresos" y el cierre
-- muestren bruto, impuesto y lo que le queda.
--
-- Tres regímenes (fuentes del SII en docs/regimen-tributario.md):
--   honorarios: persona natural con boleta de honorarios. No lleva IVA (art. 12 E N°8 DL 825);
--               se estima la retención (15,25% en 2026, Ley 21.133).
--   exento:     empresa o sociedad con prestaciones de salud ambulatorias exentas de IVA
--               (art. 12 E N°20 DL 825, Ley 21.420). Ni IVA ni retención.
--   afecto:     empresa que cobra IVA (19%, art. 14 DL 825). El precio se entiende con IVA incluido.
-- Con régimen de empresa, cada prestación puede ir distinta del perfil (por ejemplo, una consulta
-- exenta y una ecografía estética afecta). Con honorarios no hay IVA en ninguna.

create type public.regimen_tributario as enum ('honorarios', 'exento', 'afecto');

-- Dato privado de la profesional: va en su propia tabla y no en "profesionales", que es pública.
create table public.datos_tributarios (
  profesional_id uuid primary key references public.profesionales (id) on delete cascade,
  regimen public.regimen_tributario not null default 'honorarios',
  actualizado_en timestamptz not null default now()
);
create trigger datos_tributarios_actualizado before update on public.datos_tributarios
  for each row execute function public.tocar_actualizado();

alter table public.datos_tributarios enable row level security;
create policy "ver mi régimen" on public.datos_tributarios for select to authenticated
  using (profesional_id = (select auth.uid()));
create policy "crear mi régimen" on public.datos_tributarios for insert to authenticated
  with check (profesional_id = (select auth.uid()));
create policy "cambiar mi régimen" on public.datos_tributarios for update to authenticated
  using (profesional_id = (select auth.uid())) with check (profesional_id = (select auth.uid()));
revoke all on public.datos_tributarios from anon, authenticated;
-- update incluye profesional_id porque el upsert lo reescribe; la política exige que siga siendo la propia.
grant select, insert (profesional_id, regimen), update (profesional_id, regimen) on public.datos_tributarios to authenticated;

-- IVA por prestación: null = como diga el perfil.
alter table public.servicios
  add column tratamiento_iva text constraint servicios_tratamiento_iva check (tratamiento_iva in ('exento', 'afecto'));

-- Cada cobro guarda el régimen con que se cobró: cambiar el perfil no reescribe el pasado.
-- Los cobros anteriores a esta migración quedan como honorarios, que es como se calculaban.
alter table public.pagos
  add column regimen public.regimen_tributario not null default 'honorarios',
  add column afecto_iva boolean not null default false,
  add constraint pagos_iva_solo_empresa check (not (afecto_iva and regimen = 'honorarios'));

-- Régimen y si lleva IVA, para un cobro de esta profesional y esta prestación.
create function public.regimen_de_cobro(p_profesional uuid, p_servicio uuid,
  out regimen public.regimen_tributario, out afecto_iva boolean)
language sql stable security definer set search_path = '' as $$
  select r.regimen,
         r.regimen <> 'honorarios'
           and coalesce((select s.tratamiento_iva from public.servicios s
                          where s.id = p_servicio and s.profesional_id = p_profesional),
                        r.regimen::text) = 'afecto'
  from (select coalesce((select d.regimen from public.datos_tributarios d where d.profesional_id = p_profesional),
                        'honorarios'::public.regimen_tributario) as regimen) r;
$$;

create function public.pagos_fijar_regimen() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_servicio uuid;
begin
  select c.servicio_id into v_servicio from public.citas c where c.id = new.cita_id;
  select r.regimen, r.afecto_iva into new.regimen, new.afecto_iva
    from public.regimen_de_cobro(new.profesional_id, v_servicio) r;
  return new;
end;
$$;
create trigger pagos_regimen before insert on public.pagos
  for each row execute function public.pagos_fijar_regimen();

-- Si la profesional elige su régimen a mitad de mes, puede aplicarlo a los cobros del mes que
-- aún no tienen boleta. Lo ya boleteado no se toca.
create function public.reaplicar_regimen(p_desde timestamptz) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_n integer;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión'; end if;
  if p_desde is null or p_desde < now() - interval '400 days' then raise exception 'Fecha no válida'; end if;
  update public.pagos p
     set (regimen, afecto_iva) = (
           select r.regimen, r.afecto_iva
             from public.regimen_de_cobro(p.profesional_id,
                    (select c.servicio_id from public.citas c where c.id = p.cita_id)) r)
   where p.profesional_id = auth.uid()
     and p.fecha >= p_desde
     and not p.boleta_emitida;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke execute on function public.regimen_de_cobro(uuid, uuid) from anon, authenticated, public;
revoke execute on function public.pagos_fijar_regimen() from anon, authenticated, public;
revoke execute on function public.reaplicar_regimen(timestamptz) from anon, public;
grant execute on function public.reaplicar_regimen(timestamptz) to authenticated;
