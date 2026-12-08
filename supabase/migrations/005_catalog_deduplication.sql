-- Bloqueo transaccional de duplicados. No elimina ni fusiona juegos existentes.
-- Misma URL principal, o mismo título+autor en una plataforma de ejecución común.
-- La versión y el slug no crean una identidad nueva. Homónimos de autores distintos sí.
create or replace function public.pa_identity_text(value text) returns text
language sql immutable parallel safe set search_path=public,pg_temp as $$
 select regexp_replace(lower(translate(coalesce(value,''),'ÁÉÍÓÚÜÑáéíóúüñ','AEIOUUNaeiouun')),'[^a-z0-9+]','','g');
$$;
create or replace function public.pa_identity_keys(p_title text,p_developer text,p_console text,p_platforms text[],p_url text)
returns setof text language sql immutable parallel safe set search_path=public,pg_temp as $$
 select 'title:'||public.pa_identity_text(p_title)||':'||public.pa_identity_text(p_developer)||':'||p
 from (select distinct unnest(case when cardinality(p_platforms)>0 then p_platforms else array['console-'||public.pa_identity_text(p_console)] end) as p) s
 where public.pa_identity_text(p_title)<>''
 union
 select 'url:'||rtrim(split_part(btrim(p_url),'#',1),'/') where coalesce(btrim(p_url),'')<>'';
$$;
create table if not exists public.pa_game_identity_keys(
 identity_key text primary key,
 game_id bigint not null references public.games(id) on delete cascade
);
create index if not exists pa_game_identity_game_idx on public.pa_game_identity_keys(game_id);
alter table public.pa_game_identity_keys enable row level security;
revoke all on public.pa_game_identity_keys from public,anon,authenticated;
grant all on public.pa_game_identity_keys to service_role;
-- La carga inicial falla ante colisiones para exigir revisión, nunca borra fichas.
do $$ begin
 if exists(select k from public.games g cross join lateral public.pa_identity_keys(g.title,g.developer,g.console,g.platform_slugs,g.download_url) k group by k having count(distinct g.id)>1) then
  raise exception 'Hay identidades duplicadas previas; revisar antes de instalar la protección';
 end if;
end $$;
insert into public.pa_game_identity_keys(identity_key,game_id)
 select k,g.id from public.games g cross join lateral public.pa_identity_keys(g.title,g.developer,g.console,g.platform_slugs,g.download_url) k
 on conflict(identity_key) do update set game_id=excluded.game_id where public.pa_game_identity_keys.game_id=excluded.game_id;
create or replace function public.pa_guard_game_identity() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare k text; owner_id bigint;
begin
 delete from public.pa_game_identity_keys where game_id=new.id;
 for k in select * from public.pa_identity_keys(new.title,new.developer,new.console,new.platform_slugs,new.download_url) order by 1 loop
  -- El índice único serializa también inserciones simultáneas, sin consulta previa vulnerable.
  insert into public.pa_game_identity_keys(identity_key,game_id) values(k,new.id)
  on conflict(identity_key) do update set game_id=public.pa_game_identity_keys.game_id
  returning game_id into owner_id;
  if owner_id<>new.id then
   raise exception using errcode='23505',message='Este juego ya está en el catálogo',detail='existing_game_id='||owner_id,constraint='pa_games_identity_unique';
  end if;
 end loop;
 return new;
end;
$$;
revoke all on function public.pa_guard_game_identity() from public,anon,authenticated;
drop trigger if exists games_guard_identity on public.games;
create trigger games_guard_identity after insert or update of title,developer,console,platform_slugs,download_url on public.games
for each row execute function public.pa_guard_game_identity();
comment on table public.pa_game_identity_keys is 'Identidades transaccionales del catálogo: título+autor+plataforma y URL principal, independientes de slug y versión.';
