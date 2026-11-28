-- CU-12: la profesional agenda citas para sus propias pacientes desde el panel.
-- Puede elegir a una paciente que ya atiende o registrar a una nueva. La paciente nueva
-- se crea en el servidor (service role) y queda marcada con la profesional que la registró.

-- Quién registró a la paciente desde el panel. Solo lo escribe el servidor: la API no
-- tiene permiso de update sobre esta columna (los grants de perfiles son por columna).
alter table public.perfiles
  add column registrado_por uuid references public.profesionales (id) on delete set null;
create index on public.perfiles (registrado_por) where registrado_por is not null;

-- La profesional ve también a las pacientes que ella registró, aunque aún no tengan cita.
drop policy "profesional ve a sus pacientes" on public.perfiles;
create policy "profesional ve a sus pacientes" on public.perfiles for select to authenticated
  using (
    registrado_por = (select auth.uid())
    or exists (select 1 from public.citas c where c.paciente_id = perfiles.id and c.profesional_id = (select auth.uid()))
    or exists (select 1 from public.fichas f where f.paciente_id = perfiles.id and f.profesional_id = (select auth.uid()))
  );

-- ¿Es esta persona paciente de la profesional? Cita previa, ficha, derivación recibida
-- o registrada por ella. Una profesional no puede agendar a cualquier usuaria por su id.
create function public.es_mi_paciente(p_paciente uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfiles p where p.id = p_paciente and p.registrado_por = auth.uid())
      or exists (select 1 from public.citas c where c.paciente_id = p_paciente and c.profesional_id = auth.uid())
      or exists (select 1 from public.fichas f where f.paciente_id = p_paciente and f.profesional_id = auth.uid())
      or exists (select 1 from public.derivaciones d where d.paciente_id = p_paciente and d.a_profesional = auth.uid() and d.estado <> 'rechazada');
$$;
revoke execute on function public.es_mi_paciente(uuid) from anon, authenticated, public;

-- Agendar (CU-12): la profesional crea una cita para una de sus pacientes, en un bloque
-- libre de su horario. Respeta los mismos choques que la reserva en línea (bloqueos,
-- otras citas de la profesional y otras citas de la paciente).
create function public.agendar_paciente(
  p_paciente uuid, p_servicio uuid, p_inicio timestamptz, p_motivo text default null
) returns public.citas
language plpgsql security definer set search_path = '' as $$
declare
  v_srv public.servicios;
  v_fin timestamptz;
  v_cita public.citas;
  v_restriccion text;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión'; end if;
  if not public.es_profesional() then raise exception 'Solo una profesional puede agendar pacientes'; end if;
  select * into v_srv from public.servicios s
  where s.id = p_servicio and s.profesional_id = auth.uid() and s.activo;
  if not found then raise exception 'Elige una de tus prestaciones activas'; end if;
  if p_paciente is null or p_paciente = auth.uid() then raise exception 'Paciente no encontrada'; end if;
  if not public.es_mi_paciente(p_paciente) then raise exception 'Paciente no encontrada'; end if;
  if p_inicio is null or p_inicio < now() then raise exception 'Elige una hora que no haya pasado'; end if;
  if p_inicio > now() + interval '180 days' then raise exception 'Solo se puede agendar hasta 6 meses adelante'; end if;
  v_fin := p_inicio + make_interval(mins => v_srv.duracion_min);
  if not public.bloque_valido(auth.uid(), p_inicio, v_fin) then
    raise exception 'Ese horario no está libre en tu agenda';
  end if;
  insert into public.citas (profesional_id, paciente_id, servicio_id, inicio, fin, motivo)
  values (auth.uid(), p_paciente, p_servicio, p_inicio, v_fin, nullif(left(trim(p_motivo), 500), ''))
  returning * into v_cita;
  return v_cita;
exception
  when exclusion_violation then
    get stacked diagnostics v_restriccion = constraint_name;
    if v_restriccion = 'sin_dobles_citas_paciente' then
      raise exception 'Tu paciente ya tiene otra cita a esa hora';
    end if;
    raise exception 'Ese horario no está libre en tu agenda';
end;
$$;
revoke execute on function public.agendar_paciente(uuid, uuid, timestamptz, text) from anon, public;
grant execute on function public.agendar_paciente(uuid, uuid, timestamptz, text) to authenticated;
