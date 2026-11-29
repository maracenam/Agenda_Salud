-- Editor de horarios arrastrable: la profesional guarda su semana tipo completa de una vez.
-- Reemplaza todas sus franjas en una sola transacción, así mover una franja sobre el hueco
-- que deja otra nunca choca a medio camino y un error no deja la semana a medias.
-- security invoker: corre con los permisos de quien llama, así que las políticas RLS de
-- horarios ("gestionar mis horarios") siguen mandando.
create function public.guardar_semana(p_franjas jsonb) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  v_yo uuid := auth.uid();
  v_n integer;
begin
  if v_yo is null or not public.es_profesional() then
    raise exception 'No tienes permiso para hacer esto' using errcode = '42501';
  end if;
  if jsonb_typeof(p_franjas) is distinct from 'array' then
    raise exception 'No pudimos leer tus horarios';
  end if;
  if jsonb_array_length(p_franjas) > 60 then
    raise exception 'Puedes tener hasta 60 franjas en la semana';
  end if;

  delete from public.horarios where profesional_id = v_yo;

  begin
    insert into public.horarios (profesional_id, dia_semana, hora_inicio, hora_fin)
    select v_yo, (e->>'dia_semana')::smallint, (e->>'hora_inicio')::time, (e->>'hora_fin')::time
    from jsonb_array_elements(p_franjas) e;
  exception
    when exclusion_violation then
      raise exception 'Hay dos franjas del mismo día que se cruzan';
    when check_violation then
      raise exception 'Una franja termina antes de empezar';
    when invalid_datetime_format or datetime_field_overflow or invalid_text_representation or not_null_violation then
      raise exception 'Una franja tiene una hora no válida';
  end;

  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke execute on function public.guardar_semana(jsonb) from anon, public;
grant execute on function public.guardar_semana(jsonb) to authenticated;
