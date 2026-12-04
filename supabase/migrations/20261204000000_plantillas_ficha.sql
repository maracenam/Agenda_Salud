-- CU-16: plantillas de ficha clínica.
-- Cada profesional puede tener sus propias plantillas (copiadas de una predeterminada,
-- duplicadas o desde cero) y elegir cuál usa. Las predeterminadas viven en el código
-- (src/lib/plantillas.ts) y no ocupan filas. Sin plantilla activa, la ficha usa la
-- predeterminada de su especialidad, igual que antes: nada cambia para quien no la toca.
--
-- Las fichas y atenciones NO se modifican: los valores siguen en datos_especialidad por
-- clave, y quitar un campo de una plantilla no borra nada de lo ya escrito.

create table public.plantillas_ficha (
  id uuid primary key default gen_random_uuid(),
  profesional_id uuid not null references public.profesionales (id) on delete cascade,
  nombre text not null check (char_length(btrim(nombre)) between 2 and 80),
  descripcion text check (char_length(descripcion) <= 300),
  -- Predeterminada de la que salió (solo informativo)
  origen text check (origen ~ '^[a-z][a-z0-9-]{0,59}$'),
  campos_ficha jsonb not null default '[]'::jsonb
    check (jsonb_typeof(campos_ficha) = 'array' and jsonb_array_length(campos_ficha) <= 40),
  campos_atencion jsonb not null default '[]'::jsonb
    check (jsonb_typeof(campos_atencion) = 'array' and jsonb_array_length(campos_atencion) <= 20),
  ocultos jsonb not null default '[]'::jsonb
    check (jsonb_typeof(ocultos) = 'array' and jsonb_array_length(ocultos) <= 10),
  retirados jsonb not null default '[]'::jsonb
    check (jsonb_typeof(retirados) = 'array' and jsonb_array_length(retirados) <= 200),
  activa boolean not null default false,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  -- Tope de tamaño para que nadie guarde megas de JSON en una plantilla
  constraint plantillas_ficha_tamano check (
    octet_length(campos_ficha::text) + octet_length(campos_atencion::text) + octet_length(retirados::text) <= 60000
  )
);

create index plantillas_ficha_profesional on public.plantillas_ficha (profesional_id, creado_en);
-- Una sola plantilla activa por profesional
create unique index plantillas_ficha_una_activa on public.plantillas_ficha (profesional_id) where activa;

create trigger plantillas_ficha_actualizado before update on public.plantillas_ficha
  for each row execute function public.tocar_actualizado();

-- La plantilla no cambia de dueña y cada profesional tiene como máximo 30.
create function public.proteger_plantilla_ficha() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.profesional_id <> old.profesional_id then
    raise exception 'Una plantilla no cambia de dueña';
  end if;
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended('plantillas_ficha:' || new.profesional_id::text, 0));
    if (select count(*) from public.plantillas_ficha where profesional_id = new.profesional_id) >= 30 then
      raise exception 'Puedes tener hasta 30 plantillas. Borra alguna que no uses.';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.proteger_plantilla_ficha() from anon, authenticated, public;
create trigger plantillas_ficha_proteger before insert or update on public.plantillas_ficha
  for each row execute function public.proteger_plantilla_ficha();

alter table public.plantillas_ficha enable row level security;

-- Solo su dueña la ve y la cambia. Las pacientes y otras profesionales no ven nada.
create policy "gestionar mis plantillas" on public.plantillas_ficha for all to authenticated
  using (profesional_id = (select auth.uid()))
  with check (profesional_id = (select auth.uid()) and (select public.es_profesional()));

revoke all on public.plantillas_ficha from anon;
revoke truncate, references, trigger on public.plantillas_ficha from authenticated;
grant select, insert, update, delete on public.plantillas_ficha to authenticated;

-- Elegir la plantilla que se usa. p_plantilla null = volver a la predeterminada de la
-- especialidad. En una transacción, para no quedar nunca con dos activas ni a medias.
-- security invoker: la RLS de la tabla sigue mandando.
create function public.activar_plantilla_ficha(p_plantilla uuid)
returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null or not public.es_profesional() then
    raise exception 'Solo una profesional puede elegir su plantilla';
  end if;
  if p_plantilla is not null and not exists (
    select 1 from public.plantillas_ficha where id = p_plantilla and profesional_id = auth.uid()
  ) then
    raise exception 'Plantilla no encontrada';
  end if;
  update public.plantillas_ficha set activa = false where profesional_id = auth.uid() and activa;
  if p_plantilla is not null then
    update public.plantillas_ficha set activa = true where id = p_plantilla and profesional_id = auth.uid();
  end if;
end;
$$;
revoke execute on function public.activar_plantilla_ficha(uuid) from anon, public;
grant execute on function public.activar_plantilla_ficha(uuid) to authenticated;
