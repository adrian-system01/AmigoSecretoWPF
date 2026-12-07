create extension if not exists pgcrypto;

create table if not exists public.secret_sessions (
  id text primary key,
  password_hash text not null,
  participants text[] not null,
  assignments jsonb not null,
  participant_pins jsonb not null default '{}'::jsonb,
  pin_attempts jsonb not null default '{}'::jsonb,
  completed text[] not null default '{}'::text[],
  is_locked boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.secret_sessions enable row level security;
revoke all on table public.secret_sessions from anon, authenticated;

alter table public.secret_sessions
  add column if not exists participant_pins jsonb not null default '{}'::jsonb,
  add column if not exists pin_attempts jsonb not null default '{}'::jsonb;

do $$
begin
  if exists (
    select 1
    from public.secret_sessions s
    where ('YOVANA' = any(s.participants) and 'CINTHYA' = any(s.participants))
       or ('VIANCA' = any(s.participants) and 'BIANCA' = any(s.participants))
  ) then
    raise exception 'Cannot rename participants because the new name already exists in a session.';
  end if;
end;
$$;

update public.secret_sessions as s
set participants = array(
      select case participant.name
        when 'YOVANA' then 'CINTHYA'
        when 'VIANCA' then 'BIANCA'
        else participant.name
      end
      from unnest(s.participants) with ordinality as participant(name, ord)
      order by participant.ord
    ),
    assignments = coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'participant', case item->>'participant'
            when 'YOVANA' then 'CINTHYA'
            when 'VIANCA' then 'BIANCA'
            else item->>'participant'
          end,
          'assigned_to', case item->>'assigned_to'
            when 'YOVANA' then 'CINTHYA'
            when 'VIANCA' then 'BIANCA'
            else item->>'assigned_to'
          end
        ) order by assignment.ord
      )
      from jsonb_array_elements(s.assignments) with ordinality as assignment(item, ord)
    ), '[]'::jsonb),
    participant_pins = coalesce((
      select jsonb_object_agg(
        case pin.key when 'YOVANA' then 'CINTHYA' when 'VIANCA' then 'BIANCA' else pin.key end,
        pin.value
      )
      from jsonb_each(coalesce(s.participant_pins, '{}'::jsonb)) as pin(key, value)
    ), '{}'::jsonb),
    pin_attempts = coalesce((
      select jsonb_object_agg(
        case attempt.key when 'YOVANA' then 'CINTHYA' when 'VIANCA' then 'BIANCA' else attempt.key end,
        attempt.value
      )
      from jsonb_each(coalesce(s.pin_attempts, '{}'::jsonb)) as attempt(key, value)
    ), '{}'::jsonb),
    completed = array(
      select case participant.name
        when 'YOVANA' then 'CINTHYA'
        when 'VIANCA' then 'BIANCA'
        else participant.name
      end
      from unnest(s.completed) with ordinality as participant(name, ord)
      order by participant.ord
    ),
    updated_at = now()
where 'YOVANA' = any(s.participants)
   or 'VIANCA' = any(s.participants);

create or replace function public.generate_participant_pins(p_names text[])
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  generated_pins jsonb := '{}'::jsonb;
  generated_pin text;
  random_bytes bytea;
  i integer;
begin
  for i in 1..coalesce(array_length(p_names, 1), 0) loop
    loop
      random_bytes := gen_random_bytes(4);
      generated_pin := (
        10000
        + (
          get_byte(random_bytes, 0)::bigint * 16777216
          + get_byte(random_bytes, 1)::bigint * 65536
          + get_byte(random_bytes, 2)::bigint * 256
          + get_byte(random_bytes, 3)::bigint
        ) % 90000
      )::text;
      exit when not exists (
        select 1
        from jsonb_each_text(generated_pins) as existing(participant, pin)
        where existing.pin = generated_pin
      );
    end loop;
    generated_pins := generated_pins || jsonb_build_object(p_names[i], generated_pin);
  end loop;
  return generated_pins;
end;
$$;

do $$
declare
  session_row record;
begin
  for session_row in
    select id, participants
    from public.secret_sessions
    where (select count(*) from jsonb_object_keys(participant_pins)) <> cardinality(participants)
       or exists (
         select 1
         from unnest(participants) as participant(name)
         where not (participant_pins ? participant.name)
       )
  loop
    update public.secret_sessions
    set participant_pins = public.generate_participant_pins(session_row.participants),
        pin_attempts = '{}'::jsonb
    where id = session_row.id;
  end loop;
end;
$$;

create or replace function public.get_session_status(p_session_id text)
returns jsonb
language sql
security definer
set search_path = public, extensions, pg_temp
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
set search_path = public, extensions, pg_temp
as $$
declare
  names text[] := array[
    'LILIANA','ELMER','JUNIOR','YENIFER','ELISANDRO','ADRIAN',
    'ANTHONY','ANGELINE','CINTHYA','BIANCA','ROCIO','FABIANA',
    'ANIEL','NICSA','ANGEL','JESUS','YANINA','DYLAN','NICOLAS',
    'ANDERSON','LYAM'
  ];
  recipients text[] := array[
    'ELISANDRO','ANGELINE','CINTHYA','JUNIOR','YENIFER','BIANCA',
    'NICSA','ROCIO','ANTHONY','ANIEL','ANDERSON','JESUS',
    'ADRIAN','ANGEL','LYAM','ELMER','NICOLAS','LILIANA',
    'FABIANA','YANINA','DYLAN'
  ];
  assignments jsonb := '[]'::jsonb;
  participant_pins jsonb;
  i integer;
begin
  if coalesce(length(p_password), 0) < 8 then
    return jsonb_build_object('ok', false, 'message', 'La contraseña debe tener al menos 8 caracteres.');
  end if;

  if exists(select 1 from secret_sessions where id = p_session_id) then
    return jsonb_build_object('ok', false, 'message', 'La sesión ya fue configurada.');
  end if;

  participant_pins := jsonb_build_object(
    'LILIANA', '58427',
    'ELMER', '19368',
    'JUNIOR', '74291',
    'YENIFER', '35604',
    'ELISANDRO', '82915',
    'ADRIAN', '46732',
    'ANTHONY', '61598',
    'ANGELINE', '20874',
    'CINTHYA', '93156',
    'BIANCA', '37420',
    'ROCIO', '85631',
    'FABIANA', '49027',
    'ANIEL', '16285',
    'NICSA', '70349',
    'ANGEL', '52816',
    'JESUS', '29473',
    'YANINA', '64802',
    'DYLAN', '31759',
    'NICOLAS', '97524',
    'ANDERSON', '40286',
    'LYAM', '72653'
  );

  for i in 1..array_length(names, 1) loop
    assignments := assignments || jsonb_build_object(
      'participant', names[i],
      'assigned_to', recipients[i]
    );
  end loop;

  insert into secret_sessions(id, password_hash, participants, assignments, participant_pins)
  values (
    p_session_id,
    crypt(p_password, gen_salt('bf')),
    names,
    assignments,
    participant_pins
  );

  return jsonb_build_object('ok', true);
end;
$$;

drop function if exists public.check_participant(text, text);
drop function if exists public.enter_participant(text, text);

create or replace function public.validate_participant_pin(
  p_session_id text,
  p_name text,
  p_pin text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  session_row public.secret_sessions%rowtype;
  attempt_state jsonb;
  attempt_count integer;
  window_started_at timestamptz;
  locked_until timestamptz;
begin
  select * into session_row
  from public.secret_sessions
  where id = p_session_id
  for update;

  if session_row.id is null then
    return jsonb_build_object('allowed', false, 'message', 'La sesión todavía no está configurada.');
  end if;

  if session_row.is_locked then
    return jsonb_build_object('allowed', false, 'message', 'La sesión ya está cerrada.');
  end if;

  if p_name is null or not (p_name = any(session_row.participants)) then
    return jsonb_build_object('allowed', false, 'message', 'Ese nombre no aparece en la lista.');
  end if;

  attempt_state := coalesce(session_row.pin_attempts->p_name, '{}'::jsonb);
  attempt_count := coalesce(nullif(attempt_state->>'count', '')::integer, 0);
  window_started_at := coalesce(
    nullif(attempt_state->>'window_started_at', '')::timestamptz,
    now()
  );
  locked_until := nullif(attempt_state->>'locked_until', '')::timestamptz;

  if locked_until is not null then
    if locked_until > now() then
      return jsonb_build_object(
        'allowed', false,
        'message', 'Demasiados intentos. Espera 15 minutos antes de volver a probar.'
      );
    end if;
    attempt_count := 0;
    window_started_at := now();
  elsif window_started_at < now() - interval '15 minutes' then
    attempt_count := 0;
    window_started_at := now();
  end if;

  if p_pin is null
     or p_pin !~ '^[0-9]{5}$'
     or (session_row.participant_pins->>p_name) is distinct from p_pin then
    attempt_count := attempt_count + 1;
    locked_until := case
      when attempt_count >= 5 then now() + interval '15 minutes'
      else null
    end;

    update public.secret_sessions as session
    set pin_attempts = jsonb_set(
          coalesce(session.pin_attempts, '{}'::jsonb),
          array[p_name],
          jsonb_build_object(
            'count', attempt_count,
            'window_started_at', window_started_at,
            'locked_until', locked_until
          ),
          true
        ),
        updated_at = now()
    where session.id = p_session_id;

    if attempt_count >= 5 then
      return jsonb_build_object(
        'allowed', false,
        'message', 'Demasiados intentos. Espera 15 minutos antes de volver a probar.'
      );
    end if;
    return jsonb_build_object('allowed', false, 'message', 'PIN incorrecto.');
  end if;

  update public.secret_sessions as session
  set pin_attempts = coalesce(session.pin_attempts, '{}'::jsonb) - p_name
  where session.id = p_session_id;

  return jsonb_build_object('allowed', true);
end;
$$;

create or replace function public.check_participant(
  p_session_id text,
  p_name text,
  p_pin text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  validation jsonb;
  session_row public.secret_sessions%rowtype;
begin
  validation := public.validate_participant_pin(p_session_id, p_name, p_pin);
  if not coalesce((validation->>'allowed')::boolean, false) then
    return jsonb_build_object(
      'allowed', false,
      'message', validation->>'message'
    );
  end if;

  select * into session_row
  from public.secret_sessions
  where id = p_session_id;

  if p_name = any(session_row.completed) then
    return jsonb_build_object('allowed', false, 'message', 'Este participante ya descubrió su amigo secreto.');
  end if;

  return jsonb_build_object('allowed', true);
end;
$$;

create or replace function public.enter_participant(
  p_session_id text,
  p_name text,
  p_pin text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  row public.secret_sessions%rowtype;
  assignment jsonb;
  completed_count integer;
  validation jsonb;
begin
  validation := public.validate_participant_pin(p_session_id, p_name, p_pin);
  if not coalesce((validation->>'allowed')::boolean, false) then
    return jsonb_build_object(
      'ok', false,
      'message', validation->>'message'
    );
  end if;

  select * into row
  from public.secret_sessions
  where id = p_session_id
  for update;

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

create or replace function public.sync_completed_participant(
  p_session_id text,
  p_name text,
  p_pin text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  session_row public.secret_sessions%rowtype;
begin
  select * into session_row
  from public.secret_sessions
  where id = p_session_id
  for update;

  if session_row.id is null then
    return jsonb_build_object('ok', false, 'message', 'La sesión todavía no está configurada.');
  end if;

  if p_name is null or not (p_name = any(session_row.participants)) then
    return jsonb_build_object('ok', false, 'message', 'Participante no válido.');
  end if;

  if (session_row.participant_pins->>p_name) is distinct from p_pin then
    return jsonb_build_object('ok', false, 'message', 'PIN incorrecto al sincronizar el progreso.');
  end if;

  if p_name = any(session_row.completed) then
    return jsonb_build_object('ok', true);
  end if;

  if session_row.is_locked then
    return jsonb_build_object('ok', false, 'message', 'La sesión ya está cerrada.');
  end if;

  update public.secret_sessions
  set completed = array_append(completed, p_name),
      is_locked = cardinality(array_append(completed, p_name)) >= cardinality(participants),
      updated_at = now()
  where id = p_session_id;

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.get_admin_status(p_session_id text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  row secret_sessions%rowtype;
  result jsonb := '[]'::jsonb;
  item jsonb;
begin
  select * into row from secret_sessions where id = p_session_id;
  if row.id is null
     or p_password is null
     or not (row.password_hash = crypt(p_password, row.password_hash)) then
    return jsonb_build_object('ok', false);
  end if;

  for item in select * from jsonb_array_elements(row.assignments)
  loop
    result := result || jsonb_build_object(
      'participant', item->>'participant',
      'assigned_to', item->>'assigned_to',
      'pin', row.participant_pins->>(item->>'participant'),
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
set search_path = public, extensions, pg_temp
as $$
declare
  row secret_sessions%rowtype;
  names text[] := array[
    'LILIANA','ELMER','JUNIOR','YENIFER','ELISANDRO','ADRIAN',
    'ANTHONY','ANGELINE','CINTHYA','BIANCA','ROCIO','FABIANA',
    'ANIEL','NICSA','ANGEL','JESUS','YANINA','DYLAN','NICOLAS',
    'ANDERSON','LYAM'
  ];
  recipients text[] := array[
    'ELISANDRO','ANGELINE','CINTHYA','JUNIOR','YENIFER','BIANCA',
    'NICSA','ROCIO','ANTHONY','ANIEL','ANDERSON','JESUS',
    'ADRIAN','ANGEL','LYAM','ELMER','NICOLAS','LILIANA',
    'FABIANA','YANINA','DYLAN'
  ];
  fixed_participant_pins jsonb := jsonb_build_object(
    'LILIANA','58427','ELMER','19368','JUNIOR','74291',
    'YENIFER','35604','ELISANDRO','82915','ADRIAN','46732',
    'ANTHONY','61598','ANGELINE','20874','CINTHYA','93156',
    'BIANCA','37420','ROCIO','85631','FABIANA','49027',
    'ANIEL','16285','NICSA','70349','ANGEL','52816',
    'JESUS','29473','YANINA','64802','DYLAN','31759',
    'NICOLAS','97524','ANDERSON','40286','LYAM','72653'
  );
  fixed_assignments jsonb := '[]'::jsonb;
  i integer;
begin
  select * into row from secret_sessions where id = p_session_id;
  if row.id is null
     or p_password is null
     or not (row.password_hash = crypt(p_password, row.password_hash)) then
    return jsonb_build_object('ok', false);
  end if;

  for i in 1..array_length(names, 1) loop
    fixed_assignments := fixed_assignments || jsonb_build_object(
      'participant', names[i],
      'assigned_to', recipients[i]
    );
  end loop;

  update secret_sessions
  set completed = '{}'::text[],
      pin_attempts = '{}'::jsonb,
      is_locked = false,
      participants = names,
      assignments = fixed_assignments,
      participant_pins = fixed_participant_pins,
      updated_at = now()
  where id = p_session_id;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.reset_participant(
  p_session_id text,
  p_password text,
  p_name text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  row secret_sessions%rowtype;
begin
  select * into row from secret_sessions where id = p_session_id for update;
  if row.id is null
     or p_password is null
     or not (row.password_hash = crypt(p_password, row.password_hash)) then
    return jsonb_build_object('ok', false, 'message', 'Contraseña incorrecta.');
  end if;

  if p_name is null or not (p_name = any(row.participants)) then
    return jsonb_build_object('ok', false, 'message', 'Participante no válido.');
  end if;

  update secret_sessions
  set completed = array_remove(completed, p_name),
      is_locked = false,
      updated_at = now()
  where id = p_session_id;

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.change_admin_password(
  p_session_id text,
  p_old_password text,
  p_new_password text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  row secret_sessions%rowtype;
begin
  if coalesce(length(p_new_password), 0) < 8 then
    return jsonb_build_object('ok', false, 'message', 'La contraseña debe tener al menos 8 caracteres.');
  end if;

  select * into row from secret_sessions where id = p_session_id for update;
  if row.id is null
     or p_old_password is null
     or not (row.password_hash = crypt(p_old_password, row.password_hash)) then
    return jsonb_build_object('ok', false, 'message', 'Contraseña actual incorrecta.');
  end if;

  update secret_sessions
  set password_hash = crypt(p_new_password, gen_salt('bf')),
      updated_at = now()
  where id = p_session_id;

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.new_draw_session(p_session_id text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  row secret_sessions%rowtype;
  names text[] := array[
    'LILIANA','ELMER','JUNIOR','YENIFER','ELISANDRO','ADRIAN',
    'ANTHONY','ANGELINE','CINTHYA','BIANCA','ROCIO','FABIANA',
    'ANIEL','NICSA','ANGEL','JESUS','YANINA','DYLAN','NICOLAS',
    'ANDERSON','LYAM'
  ];
  assignments jsonb := '[]'::jsonb;
  participant_pins jsonb;
  i integer;
begin
  select * into row from secret_sessions where id = p_session_id;
  if row.id is null
     or p_password is null
     or not (row.password_hash = crypt(p_password, row.password_hash)) then
    return jsonb_build_object('ok', false);
  end if;

  participant_pins := public.generate_participant_pins(names);
  assignments := '[]'::jsonb;
  for i in 1..21 loop
    assignments := assignments || jsonb_build_object(
      'participant', names[i],
      'assigned_to',
      case names[i]
        when 'ELMER' then 'ANGELINE'
        when 'JUNIOR' then 'CINTHYA'
        when 'YENIFER' then 'JUNIOR'
        when 'ELISANDRO' then 'YENIFER'
        when 'ADRIAN' then 'BIANCA'
        when 'ANTHONY' then 'NICSA'
        when 'ANGELINE' then 'ROCIO'
        when 'CINTHYA' then 'ANTHONY'
        when 'BIANCA' then 'ANIEL'
        when 'ROCIO' then 'ANDERSON'
        when 'FABIANA' then 'JESUS'
        when 'ANIEL' then 'ADRIAN'
        when 'NICSA' then 'ANGEL'
        when 'ANGEL' then 'LYAM'
        when 'JESUS' then 'ELMER'
        when 'YANINA' then 'NICOLAS'
        when 'DYLAN' then 'LILIANA'
        when 'NICOLAS' then 'FABIANA'
        when 'LILIANA' then 'ELISANDRO'
        when 'ANDERSON' then 'YANINA'
        when 'LYAM' then 'DYLAN'
      end
    );
  end loop;

  update secret_sessions
  set participants = names,
      assignments = assignments,
      participant_pins = participant_pins,
      pin_attempts = '{}'::jsonb,
      completed = '{}'::text[],
      is_locked = false,
      updated_at = now()
  where id = p_session_id;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.get_session_status(text) from public;
revoke all on function public.setup_session(text,text) from public;
revoke all on function public.generate_participant_pins(text[]) from public, anon, authenticated;
revoke all on function public.validate_participant_pin(text,text,text) from public, anon, authenticated;
revoke all on function public.check_participant(text,text,text) from public, anon, authenticated;
revoke all on function public.enter_participant(text,text,text) from public, anon, authenticated;
revoke all on function public.sync_completed_participant(text,text,text) from public, anon, authenticated;
revoke all on function public.get_admin_status(text,text) from public;
revoke all on function public.reset_session(text,text) from public;
revoke all on function public.reset_participant(text,text,text) from public;
revoke all on function public.change_admin_password(text,text,text) from public;
revoke all on function public.new_draw_session(text,text) from public;

grant execute on function public.get_session_status(text) to anon, authenticated;
grant execute on function public.setup_session(text,text) to anon, authenticated;
grant execute on function public.check_participant(text,text,text) to anon, authenticated;
grant execute on function public.enter_participant(text,text,text) to anon, authenticated;
grant execute on function public.sync_completed_participant(text,text,text) to anon, authenticated;
grant execute on function public.get_admin_status(text,text) to anon, authenticated;
grant execute on function public.reset_session(text,text) to anon, authenticated;
grant execute on function public.reset_participant(text,text,text) to anon, authenticated;
grant execute on function public.change_admin_password(text,text,text) to anon, authenticated;
grant execute on function public.new_draw_session(text,text) to anon, authenticated;

notify pgrst, 'reload schema';
