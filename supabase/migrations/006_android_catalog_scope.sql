-- PixelArchivo: catálogo público orientado a Android.
-- No confundir el origen PC/PSP/etc. con el sistema en el que se juega.
create or replace function public.pa_has_android_route(p_platforms text[])
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select 'android'=any(coalesce(p_platforms,'{}'::text[])) or exists(
  select 1 from public.emulators e where e.enabled and e.platform_slugs && coalesce(p_platforms,'{}'::text[])
  and exists(select 1 from unnest(e.operating_systems) os where lower(os)='android')
 );
$$;
create or replace function public.pa_guard_android_catalog() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.status='published' and not public.pa_has_android_route(new.platform_slugs) then
  raise exception 'Solo se publica contenido con destino Android o una plataforma con emulador Android habilitado. Conserva esta ficha como borrador hasta documentar su ruta móvil.';
 end if;
 return new;
end;
$$;
revoke all on function public.pa_guard_android_catalog() from public,anon,authenticated;
drop trigger if exists games_guard_android_scope on public.games;
create trigger games_guard_android_scope before insert or update of status,platform_slugs on public.games
for each row execute function public.pa_guard_android_catalog();
comment on function public.pa_has_android_route(text[]) is 'Filtro estructural del alcance móvil. No certifica que un juego concreto sea jugable ni sustituye su revisión editorial.';
