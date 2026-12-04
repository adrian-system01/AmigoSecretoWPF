create extension if not exists pgcrypto;

create table if not exists public.secret_sessions (
  id text primary key,
  password_hash text not null,
  participants text[] not null,
  assignments jsonb not null,
  completed text[] not null default '{}'::text[],
  is_locked boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.secret_sessions enable row level security;
revoke all on table public.secret_sessions from anon, authenticated;

create or replace function public.get_session_status(p_session_id text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'exists', exists(select 1 from secret_sessions where id = p_session_id),
    'is_locked', coalesce((select is_locked from secret_sessions where id = p_session_id), false),
    'completed_count', coalesce((select coalesce(cardinality(completed), 0) from secret_sessions where id = p_session_id), 0)
  );
$$;

create or replace function public.setup_session(p_session_id text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  names text[] := array[
    'LILIANA','ELMER','JUNIOR','YENIFER','ELISANDRO','ADRIAN',
    'ANTHONY','ANGELINE','YOVANA','VIANCA','CINTHIA','FABIANA',
    'ANIEL','NICSA','ANGEL','JESUS','YANINA','DYLAN','NICOLAS'
  ];
  recipients text[] := names;
  assignments jsonb := '[]'::jsonb;
  i integer;
  j integer;
  temporary text;
  offset integer;
  assigned text;
begin
  if coalesce(length(p_password), 0) < 8 then
    return jsonb_build_object('ok', false, 'message', 'La contraseña debe tener al menos 8 caracteres.');
  end if;

  if exists(select 1 from secret_sessions where id = p_session_id) then
    return jsonb_build_object('ok', false, 'message', 'La sesión ya fue configurada.');
  end if;

  for i in reverse 19..2 loop
    j := 1 + floor(random() * i)::integer;
    temporary := names[i];
    names[i] := names[j];
    names[j] := temporary;
  end loop;

  offset := 1 + floor(random() * 18)::integer;

  for i in 1..19 loop
    assigned := names[1 + ((i - 1 + offset) % 19)];
    assignments := assignments || jsonb_build_object('participant', names[i], 'assigned_to', assigned);
  end loop;

  insert into secret_sessions(id, password_hash, participants, assignments)
  values (
    p_session_id,
    crypt(p_password, gen_salt('bf')),
    names,
    assignments
  );

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.check_participant(p_session_id text, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  row secret_sessions%rowtype;
begin
  select * into row from secret_sessions where id = p_session_id for share;

  if row.id is null then
    return jsonb_build_object('allowed', false, 'message', 'La sesión todavía no está configurada.');
  end if;

  if row.is_locked then
    return jsonb_build_object('allowed', false, 'message', 'La sesión ya está cerrada.');
  end if;

  if not (p_name = any(row.participants)) then
    return jsonb_build_object('allowed', false, 'message', 'Ese nombre no aparece en la lista.');
  end if;

  if p_name = any(row.completed) then
    return jsonb_build_object('allowed', false, 'message', 'Este participante ya descubrió su amigo secreto.');
  end if;

  return jsonb_build_object('allowed', true);
end;
$$;

create or replace function public.enter_participant(p_session_id text, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  row secret_sessions%rowtype;
  assignment jsonb;
  completed_count integer;
begin
  select * into row from secret_sessions where id = p_session_id for update;

  if row.id is null then
    return jsonb_build_object('ok', false, 'message', 'La sesión no existe.');
  end if;

  if p_name = any(row.completed) then
    return jsonb_build_object('ok', false, 'message', 'Este participante ya completó el sorteo.');
  end if;

  select item into assignment
  from jsonb_array_elements(row.assignments) item
  where item->>'participant' = p_name;

  if assignment is null then
    return jsonb_build_object('ok', false, 'message', 'Participante no válido.');
  end if;

  update secret_sessions
  set completed = array_append(completed, p_name),
      is_locked = cardinality(array_append(completed, p_name)) >= cardinality(participants),
      updated_at = now()
  where id = p_session_id;

  select cardinality(completed) into completed_count
  from secret_sessions where id = p_session_id;

  return jsonb_build_object(
    'ok', true,
    'assigned', assignment->>'assigned_to',
    'is_locked', completed_count >= cardinality(row.participants)
  );
end;
$$;

create or replace function public.get_admin_status(p_session_id text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  row secret_sessions%rowtype;
  result jsonb := '[]'::jsonb;
  item jsonb;
begin
  select * into row from secret_sessions where id = p_session_id;
  if row.id is null or not (row.password_hash = crypt(p_password, row.password_hash)) then
    return jsonb_build_object('ok', false);
  end if;

  for item in select * from jsonb_array_elements(row.assignments)
  loop
    result := result || jsonb_build_object(
      'participant', item->>'participant',
      'assigned_to', item->>'assigned_to',
      'completed', (item->>'participant') = any(row.completed)
    );
  end loop;

  return jsonb_build_object(
    'ok', true,
    'completed_count', cardinality(row.completed),
    'assignments', result
  );
end;
$$;

create or replace function public.reset_session(p_session_id text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  row secret_sessions%rowtype;
begin
  select * into row from secret_sessions where id = p_session_id;
  if row.id is null or not (row.password_hash = crypt(p_password, row.password_hash)) then
    return jsonb_build_object('ok', false);
  end if;

  update secret_sessions
  set completed = '{}'::text[], is_locked = false, updated_at = now()
  where id = p_session_id;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.new_draw_session(p_session_id text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  row secret_sessions%rowtype;
  names text[] := array[
    'LILIANA','ELMER','JUNIOR','YENIFER','ELISANDRO','ADRIAN',
    'ANTHONY','ANGELINE','YOVANA','VIANCA','CINTHIA','FABIANA',
    'ANIEL','NICSA','ANGEL','JESUS','YANINA','DYLAN','NICOLAS'
  ];
  assignments jsonb := '[]'::jsonb;
  i integer;
  j integer;
  temporary text;
  offset integer;
begin
  select * into row from secret_sessions where id = p_session_id;
  if row.id is null or not (row.password_hash = crypt(p_password, row.password_hash)) then
    return jsonb_build_object('ok', false);
  end if;

  for i in reverse 19..2 loop
    j := 1 + floor(random() * i)::integer;
    temporary := names[i];
    names[i] := names[j];
    names[j] := temporary;
  end loop;

  offset := 1 + floor(random() * 18)::integer;
  for i in 1..19 loop
    assignments := assignments || jsonb_build_object(
      'participant', names[i],
      'assigned_to', names[1 + ((i - 1 + offset) % 19)]
    );
  end loop;

  update secret_sessions
  set participants = names,
      assignments = assignments,
      completed = '{}'::text[],
      is_locked = false,
      updated_at = now()
  where id = p_session_id;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.get_session_status(text) from public;
revoke all on function public.setup_session(text,text) from public;
revoke all on function public.check_participant(text,text) from public;
revoke all on function public.enter_participant(text,text) from public;
revoke all on function public.get_admin_status(text,text) from public;
revoke all on function public.reset_session(text,text) from public;
revoke all on function public.new_draw_session(text,text) from public;

grant execute on function public.get_session_status(text) to anon, authenticated;
grant execute on function public.setup_session(text,text) to anon, authenticated;
grant execute on function public.check_participant(text,text) to anon, authenticated;
grant execute on function public.enter_participant(text,text) to anon, authenticated;
grant execute on function public.get_admin_status(text,text) to anon, authenticated;
grant execute on function public.reset_session(text,text) to anon, authenticated;
grant execute on function public.new_draw_session(text,text) to anon, authenticated;
