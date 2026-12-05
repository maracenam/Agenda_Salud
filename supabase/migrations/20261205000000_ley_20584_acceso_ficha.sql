-- Ley 20.584 (derechos y deberes del paciente), arts. 12 y 13: la ficha clínica es dato
-- sensible y reservado. Solo acceden quienes participan en la atención, la paciente titular
-- y un tercero autorizado por ella (tribunales y fiscales quedan fuera de la plataforma).
--
-- 1. La paciente titular puede ver su ficha y su historial de atenciones (solo lectura).
-- 2. La paciente autoriza a un tercero con invitación por correo, y puede revocarla.
-- 3. El resumen clínico de una derivación lo ve la colega solo si la paciente lo autoriza.
-- 4. Cada apertura queda en la bitácora (auditoria) con quién, cuándo, qué ficha y en
--    calidad de qué (profesional, titular o tercero). La paciente y la profesional la ven.
--
-- Nadie lee fichas ajenas por la API: la paciente y el tercero no tienen políticas sobre
-- fichas ni atenciones. Todo pasa por abrir_ficha(), que comprueba el permiso y deja el
-- registro en la misma transacción. No hay forma de leer sin dejar huella.

-- Autorizaciones -----------------------------------------------------------------------
create table public.autorizaciones_ficha (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references public.perfiles (id) on delete cascade,
  -- A quién invita la paciente. Solo una cuenta con este correo puede aceptar.
  nombre text not null check (char_length(btrim(nombre)) between 2 and 120),
  email text not null check (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  relacion text check (char_length(relacion) <= 60),
  -- null: todas sus fichas. Si no, solo la ficha que lleva esa profesional.
  profesional_id uuid references public.profesionales (id) on delete cascade,
  -- Hash del enlace de invitación (el enlace mismo solo viaja por correo).
  token_hash text not null unique,
  invitacion_vence timestamptz not null default now() + interval '14 days',
  tercero_id uuid references public.perfiles (id) on delete cascade,
  aceptada_en timestamptz,
  creada_en timestamptz not null default now(),
  revocada_en timestamptz,
  check (tercero_id is null or tercero_id <> paciente_id),
  check ((tercero_id is null) = (aceptada_en is null))
);
create index on public.autorizaciones_ficha (paciente_id, creada_en desc);
create index on public.autorizaciones_ficha (tercero_id) where tercero_id is not null and revocada_en is null;

alter table public.autorizaciones_ficha enable row level security;
-- La paciente ve sus autorizaciones. Se crean, aceptan y revocan solo con las funciones.
create policy "ver mis autorizaciones" on public.autorizaciones_ficha for select to authenticated
  using (paciente_id = (select auth.uid()));
revoke all on public.autorizaciones_ficha from anon;
revoke all on public.autorizaciones_ficha from authenticated;
grant select (id, paciente_id, nombre, email, relacion, profesional_id, invitacion_vence, tercero_id, aceptada_en, creada_en, revocada_en)
  on public.autorizaciones_ficha to authenticated;

-- ¿En calidad de qué puede la sesión abrir esta ficha? null si no puede.
create function public.acceso_a_ficha(p_ficha uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when f.profesional_id = auth.uid() then 'profesional'
    when f.paciente_id = auth.uid() then 'titular'
    when exists (
      select 1 from public.autorizaciones_ficha a
      where a.paciente_id = f.paciente_id and a.tercero_id = auth.uid() and a.revocada_en is null
        and (a.profesional_id is null or a.profesional_id = f.profesional_id)
    ) then 'tercero'
  end
  from public.fichas f where f.id = p_ficha and auth.uid() is not null;
$$;
revoke execute on function public.acceso_a_ficha(uuid) from anon, authenticated, public;

-- Fichas que la sesión puede abrir como titular o tercero (sin contenido clínico).
create function public.fichas_visibles()
returns table (
  ficha_id uuid, como text, paciente_id uuid, paciente_nombre text,
  profesional_id uuid, profesional_nombre text, especialidad text, actualizado_en timestamptz,
  autorizada_por text
)
language sql stable security definer set search_path = '' as $$
  select f.id, 'titular', f.paciente_id, pa.nombre, f.profesional_id, pr.nombre, e.nombre, f.actualizado_en, null::text
  from public.fichas f
  join public.perfiles pa on pa.id = f.paciente_id
  join public.profesionales pr on pr.id = f.profesional_id
  left join public.especialidades e on e.id = pr.especialidad_id
  where f.paciente_id = auth.uid()
  union all
  select f.id, 'tercero', f.paciente_id, pa.nombre, f.profesional_id, pr.nombre, e.nombre, f.actualizado_en, pa.nombre
  from public.fichas f
  join public.perfiles pa on pa.id = f.paciente_id
  join public.profesionales pr on pr.id = f.profesional_id
  left join public.especialidades e on e.id = pr.especialidad_id
  where f.paciente_id <> auth.uid()
    and exists (
      select 1 from public.autorizaciones_ficha a
      where a.paciente_id = f.paciente_id and a.tercero_id = auth.uid() and a.revocada_en is null
        and (a.profesional_id is null or a.profesional_id = f.profesional_id)
    )
  order by 2 desc, 8 desc;
$$;
revoke execute on function public.fichas_visibles() from anon, public;
grant execute on function public.fichas_visibles() to authenticated;

-- Abre una ficha en modo lectura (titular o tercero): comprueba el permiso, deja la
-- apertura en la bitácora y devuelve la ficha, las atenciones y la plantilla para mostrarla.
create function public.abrir_ficha(p_ficha uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_como text := public.acceso_a_ficha(p_ficha);
  f public.fichas;
  v jsonb;
begin
  if v_como is null or v_como = 'profesional' then raise exception 'Ficha no encontrada'; end if;
  select * into f from public.fichas where id = p_ficha;
  insert into public.auditoria (actor, accion, tabla, registro, paciente_id, detalle)
  values (auth.uid(), 'lectura', 'fichas', f.id, f.paciente_id,
          jsonb_build_object('como', v_como, 'profesional_id', f.profesional_id));
  select jsonb_build_object(
    'como', v_como,
    'ficha', to_jsonb(f),
    'paciente', (select jsonb_build_object('nombre', p.nombre, 'rut', p.rut, 'fecha_nacimiento', p.fecha_nacimiento)
                 from public.perfiles p where p.id = f.paciente_id),
    'profesional', (select jsonb_build_object('nombre', pr.nombre, 'titulo', pr.titulo, 'registro_sis', pr.registro_sis,
                                              'especialidad', e.nombre, 'slug', e.slug)
                    from public.profesionales pr left join public.especialidades e on e.id = pr.especialidad_id
                    where pr.id = f.profesional_id),
    'plantilla', (select jsonb_build_object('id', t.id, 'nombre', t.nombre, 'descripcion', t.descripcion,
                                            'campos_ficha', t.campos_ficha, 'campos_atencion', t.campos_atencion,
                                            'ocultos', t.ocultos, 'retirados', t.retirados)
                  from public.plantillas_ficha t where t.profesional_id = f.profesional_id and t.activa),
    'atenciones', coalesce((select jsonb_agg(to_jsonb(a) - 'profesional_id' order by a.fecha desc)
                            from public.atenciones a where a.ficha_id = f.id), '[]'::jsonb)
  ) into v;
  return v;
end;
$$;
revoke execute on function public.abrir_ficha(uuid) from anon, public;
grant execute on function public.abrir_ficha(uuid) to authenticated;

-- La profesional deja su apertura con la ficha exacta y en calidad de profesional.
create or replace function public.registrar_lectura_ficha(p_paciente uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.citas c where c.paciente_id = p_paciente and c.profesional_id = auth.uid()
  ) then
    raise exception 'Paciente no encontrada';
  end if;
  insert into public.auditoria (actor, accion, tabla, registro, paciente_id, detalle)
  values (auth.uid(), 'lectura', 'fichas',
          (select f.id from public.fichas f where f.paciente_id = p_paciente and f.profesional_id = auth.uid()),
          p_paciente, jsonb_build_object('como', 'profesional', 'profesional_id', auth.uid()));
end;
$$;

-- Invitar a un tercero. Devuelve el enlace secreto UNA vez, para enviarlo por correo.
create function public.autorizar_tercero(
  p_nombre text, p_email text, p_relacion text default null, p_profesional uuid default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(p_email));
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
  v public.autorizaciones_ficha;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión'; end if;
  if v_email is null or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
    raise exception 'Escribe un correo válido';
  end if;
  if char_length(btrim(coalesce(p_nombre, ''))) < 2 then raise exception 'Escribe el nombre de la persona'; end if;
  if v_email = lower((select email from auth.users where id = auth.uid())) then
    raise exception 'Ese es tu propio correo';
  end if;
  if p_profesional is not null and not exists (
    select 1 from public.fichas f where f.paciente_id = auth.uid() and f.profesional_id = p_profesional
  ) then
    raise exception 'No tienes ficha con esa profesional';
  end if;
  if (select count(*) from public.autorizaciones_ficha a where a.paciente_id = auth.uid() and a.revocada_en is null) >= 10 then
    raise exception 'Puedes tener hasta 10 personas autorizadas. Quita alguna para agregar otra.';
  end if;
  if exists (
    select 1 from public.autorizaciones_ficha a
    where a.paciente_id = auth.uid() and a.email = v_email and a.revocada_en is null
      and a.profesional_id is not distinct from p_profesional
      and (a.aceptada_en is not null or a.invitacion_vence > now())
  ) then
    raise exception 'Esa persona ya tiene un permiso igual. Quítalo si quieres invitarla de nuevo.';
  end if;
  insert into public.autorizaciones_ficha (paciente_id, nombre, email, relacion, profesional_id, token_hash)
  values (auth.uid(), left(btrim(p_nombre), 120), v_email, nullif(left(btrim(p_relacion), 60), ''), p_profesional,
          encode(extensions.digest(v_token, 'sha256'), 'hex'))
  returning * into v;
  insert into public.auditoria (actor, accion, tabla, registro, paciente_id, detalle)
  values (auth.uid(), 'autorizar', 'autorizaciones_ficha', v.id, auth.uid(),
          jsonb_build_object('nombre', v.nombre, 'email', v.email, 'profesional_id', v.profesional_id));
  return jsonb_build_object('id', v.id, 'token', v_token);
end;
$$;
revoke execute on function public.autorizar_tercero(text, text, text, uuid) from anon, public;
grant execute on function public.autorizar_tercero(text, text, text, uuid) to authenticated;

-- El tercero acepta con el enlace, desde una cuenta con el correo invitado.
create function public.aceptar_autorizacion(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v public.autorizaciones_ficha;
  v_email text := lower((select email from auth.users where id = auth.uid()));
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión'; end if;
  select * into v from public.autorizaciones_ficha
  where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
  for update;
  if not found or v.revocada_en is not null then raise exception 'Esta invitación no existe o ya no está vigente'; end if;
  if v.tercero_id = auth.uid() then
    return jsonb_build_object('paciente', (select nombre from public.perfiles where id = v.paciente_id), 'ya', true);
  end if;
  if v.tercero_id is not null then raise exception 'Esta invitación ya se usó'; end if;
  if v.invitacion_vence < now() then raise exception 'La invitación venció. Pídele a la paciente que te invite de nuevo.'; end if;
  if v.paciente_id = auth.uid() then raise exception 'No puedes aceptar tu propia invitación'; end if;
  if v_email is distinct from v.email then
    raise exception 'Esta invitación es para otro correo. Ingresa con la cuenta del correo al que llegó.';
  end if;
  update public.autorizaciones_ficha set tercero_id = auth.uid(), aceptada_en = now() where id = v.id;
  insert into public.auditoria (actor, accion, tabla, registro, paciente_id, detalle)
  values (auth.uid(), 'aceptar', 'autorizaciones_ficha', v.id, v.paciente_id, jsonb_build_object('profesional_id', v.profesional_id));
  return jsonb_build_object('paciente', (select nombre from public.perfiles where id = v.paciente_id), 'ya', false);
end;
$$;
revoke execute on function public.aceptar_autorizacion(text) from anon, public;
grant execute on function public.aceptar_autorizacion(text) to authenticated;

-- La paciente quita el permiso. Corta el acceso de inmediato.
create function public.revocar_autorizacion(p_autorizacion uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.autorizaciones_ficha;
begin
  update public.autorizaciones_ficha set revocada_en = now()
  where id = p_autorizacion and paciente_id = auth.uid() and revocada_en is null
  returning * into v;
  if not found then raise exception 'Permiso no encontrado'; end if;
  insert into public.auditoria (actor, accion, tabla, registro, paciente_id, detalle)
  values (auth.uid(), 'revocar', 'autorizaciones_ficha', v.id, v.paciente_id,
          jsonb_build_object('nombre', v.nombre, 'email', v.email, 'profesional_id', v.profesional_id));
end;
$$;
revoke execute on function public.revocar_autorizacion(uuid) from anon, public;
grant execute on function public.revocar_autorizacion(uuid) to authenticated;

-- Resumen clínico de una derivación -----------------------------------------------------
-- La colega que recibe la derivación aún no atiende a la paciente: ve el resumen solo
-- cuando la paciente lo autoriza. Las derivaciones ya enviadas quedan sin autorizar.
alter table public.derivaciones
  add column con_resumen boolean generated always as (resumen is not null) stored,
  add column resumen_autorizado_en timestamptz,
  add column resumen_rechazado_en timestamptz;
-- El texto del resumen ya no se lee por la API: solo con resumen_derivacion().
revoke all on public.derivaciones from anon, authenticated;
grant select (id, de_profesional, a_profesional, paciente_id, motivo, estado, creado_en, respondida_en,
              con_resumen, resumen_autorizado_en, resumen_rechazado_en)
  on public.derivaciones to authenticated;

-- Texto del resumen. Lo ven quien lo escribió y la paciente; la colega, solo con permiso
-- de la paciente, y esa lectura queda en la bitácora.
create function public.resumen_derivacion(p_derivacion uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  d public.derivaciones;
begin
  select * into d from public.derivaciones where id = p_derivacion;
  if not found or auth.uid() is null then return null; end if;
  if auth.uid() in (d.de_profesional, d.paciente_id) then return d.resumen; end if;
  if auth.uid() = d.a_profesional and d.resumen is not null and d.resumen_autorizado_en is not null then
    insert into public.auditoria (actor, accion, tabla, registro, paciente_id, detalle)
    values (auth.uid(), 'lectura', 'derivaciones', d.id, d.paciente_id,
            jsonb_build_object('como', 'colega', 'profesional_id', d.de_profesional));
    return d.resumen;
  end if;
  return null;
end;
$$;
revoke execute on function public.resumen_derivacion(uuid) from anon, public;
grant execute on function public.resumen_derivacion(uuid) to authenticated;

-- La paciente decide si la colega ve el resumen. Si no, el resumen se borra de la derivación
-- (es una copia: la ficha original sigue con su profesional tratante).
create function public.responder_resumen_derivacion(p_derivacion uuid, p_autorizar boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  d public.derivaciones;
begin
  select * into d from public.derivaciones
  where id = p_derivacion and paciente_id = auth.uid() and resumen is not null
    and resumen_autorizado_en is null and resumen_rechazado_en is null
  for update;
  if not found then raise exception 'Derivación no encontrada'; end if;
  if p_autorizar then
    update public.derivaciones set resumen_autorizado_en = now() where id = d.id;
  else
    update public.derivaciones set resumen = null, resumen_rechazado_en = now() where id = d.id;
  end if;
  insert into public.auditoria (actor, accion, tabla, registro, paciente_id, detalle)
  values (auth.uid(), case when p_autorizar then 'autorizar_resumen' else 'rechazar_resumen' end, 'derivaciones', d.id, d.paciente_id,
          jsonb_build_object('profesional_id', d.de_profesional,
                             'nombre', (select nombre from public.profesionales where id = d.a_profesional)));
end;
$$;
revoke execute on function public.responder_resumen_derivacion(uuid, boolean) from anon, public;
grant execute on function public.responder_resumen_derivacion(uuid, boolean) to authenticated;

-- Registro de accesos ---------------------------------------------------------------------
-- Sin p_paciente: la paciente ve todo lo que se hizo con sus fichas y sus permisos.
-- Con p_paciente: la profesional ve los accesos a la ficha que ella lleva de esa paciente.
create function public.accesos_ficha(p_paciente uuid default null, p_limite int default 100)
returns table (
  en timestamptz, accion text, como text, actor_id uuid, actor_nombre text,
  ficha_id uuid, profesional_id uuid, profesional_nombre text, detalle text
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_paciente uuid := coalesce(p_paciente, auth.uid());
  v_pro uuid := null;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión'; end if;
  if p_paciente is not null and p_paciente <> auth.uid() then
    if not exists (select 1 from public.fichas f where f.paciente_id = p_paciente and f.profesional_id = auth.uid())
       and not exists (select 1 from public.citas c where c.paciente_id = p_paciente and c.profesional_id = auth.uid()) then
      raise exception 'Paciente no encontrada';
    end if;
    v_pro := auth.uid();
  end if;
  return query
  with filas as (
    select au.en, au.accion, au.tabla, au.actor, au.registro, au.detalle,
      -- Dueña de la ficha a la que se refiere el registro. Los registros antiguos de lectura
      -- (sin detalle) son de la propia profesional abriendo su ficha.
      coalesce(
        (au.detalle->>'profesional_id')::uuid,
        case au.tabla
          when 'fichas' then coalesce((select f.profesional_id from public.fichas f where f.id = au.registro),
                                      case when au.accion = 'lectura' then au.actor end)
          when 'atenciones' then (select a.profesional_id from public.atenciones a where a.id = au.registro)
        end
      ) as pro,
      case au.tabla
        when 'fichas' then coalesce(au.registro, (select f.id from public.fichas f where f.paciente_id = au.paciente_id and f.profesional_id = au.actor))
        when 'atenciones' then (select a.ficha_id from public.atenciones a where a.id = au.registro)
      end as ficha
    from public.auditoria au
    where au.paciente_id = v_paciente
      and (au.tabla in ('fichas', 'atenciones')
           or (v_pro is null and au.tabla = 'autorizaciones_ficha')
           or (au.tabla = 'derivaciones' and au.accion in ('lectura', 'autorizar_resumen', 'rechazar_resumen')))
  )
  select x.en,
    case
      when x.tabla = 'autorizaciones_ficha' then x.accion
      when x.tabla = 'derivaciones' then case when x.accion = 'lectura' then 'lectura_resumen' else x.accion end
      when x.tabla = 'atenciones' then 'registro_atencion'
      when x.accion = 'insert' then 'creacion'
      when x.accion = 'update' then 'edicion'
      else 'lectura'
    end,
    case
      when x.tabla = 'autorizaciones_ficha' then case when x.actor = v_paciente then 'titular' else 'tercero' end
      when x.tabla = 'derivaciones' and x.accion <> 'lectura' then 'titular'
      else coalesce(x.detalle->>'como', case when x.actor = x.pro then 'profesional' when x.actor = v_paciente then 'titular' else 'tercero' end)
    end,
    x.actor,
    coalesce((select p.nombre from public.perfiles p where p.id = x.actor), 'Cuenta eliminada'),
    x.ficha, x.pro,
    (select pr.nombre from public.profesionales pr where pr.id = x.pro),
    case when x.tabla in ('autorizaciones_ficha', 'derivaciones') then x.detalle->>'nombre' end
  from filas x
  where v_pro is null or x.pro = v_pro
  order by x.en desc
  limit least(greatest(coalesce(p_limite, 100), 1), 500);
end;
$$;
revoke execute on function public.accesos_ficha(uuid, int) from anon, public;
grant execute on function public.accesos_ficha(uuid, int) to authenticated;

create index if not exists auditoria_registro on public.auditoria (registro);
