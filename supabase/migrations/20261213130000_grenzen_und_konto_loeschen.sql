-- Legenden der Tiefe: Schutz vor Missbrauch und Konto löschen.
-- 1. Mengengrenzen je Konto, damit niemand die Datenbank vollschreibt.
-- 2. Ein täglicher Job räumt anonyme Konten ab, die nie oder lange nicht gespielt haben.
-- 3. Jedes Konto kann sich selbst samt allen Daten löschen (DSGVO Art. 17).

-- --- 1. Mengengrenzen ---
-- Die Trigger laufen mit den Rechten des Aufrufers; dank RLS zählen sie nur die eigenen Zeilen.

create function public.grenze_spielstaende() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.spielstaende where konto = new.konto and not geloescht) >= 12 then
    raise exception 'Zu viele Spieler in diesem Konto' using errcode = 'check_violation';
  end if;
  if (select count(*) from public.spielstaende where konto = new.konto) >= 60 then
    raise exception 'Zu viele Spielstände in diesem Konto' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger grenze_spielstaende before insert on public.spielstaende
  for each row execute function public.grenze_spielstaende();

create function public.grenze_sitzungen() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.sitzungen where konto = new.konto and beginn > now() - interval '1 day') >= 200 then
    raise exception 'Zu viele Sitzungen heute' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger grenze_sitzungen before insert on public.sitzungen
  for each row execute function public.grenze_sitzungen();

create function public.grenze_ereignisse() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.ereignisse where konto = new.konto and zeit > now() - interval '1 day') >= 1000 then
    raise exception 'Zu viele Ereignisse heute' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger grenze_ereignisse before insert on public.ereignisse
  for each row execute function public.grenze_ereignisse();

revoke execute on function public.grenze_spielstaende(), public.grenze_sitzungen(), public.grenze_ereignisse()
  from public, anon, authenticated;

-- --- 2. Alte anonyme Konten aufräumen ---
-- Gelöscht werden anonyme Konten, die nach 7 Tagen keinen Spielstand haben,
-- und anonyme Konten, in denen seit 180 Tagen niemand gespielt hat. Mit dem Konto gehen alle Daten (on delete cascade).

create function public.alte_anonyme_konten_loeschen() returns integer
  language plpgsql security definer set search_path = '' as $$
declare
  anzahl integer;
begin
  with weg as (
    delete from auth.users u
    where u.is_anonymous
      and u.created_at < now() - interval '7 days'
      and (
        not exists (select 1 from public.spielstaende s where s.konto = u.id and not s.geloescht)
        or (u.created_at < now() - interval '180 days'
            and not exists (select 1 from public.sitzungen z where z.konto = u.id and z.ende > now() - interval '180 days'))
      )
    returning 1
  )
  select count(*) into anzahl from weg;
  return anzahl;
end;
$$;
revoke execute on function public.alte_anonyme_konten_loeschen() from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.schedule('alte-anonyme-konten-loeschen', '15 3 * * *', 'select public.alte_anonyme_konten_loeschen()');

-- --- 3. Konto löschen ---
-- Löscht nur das Konto des Aufrufers, mit allen Spielständen, Sitzungen und Ereignissen.

create function public.konto_loeschen() returns void
  language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Nicht angemeldet' using errcode = 'insufficient_privilege';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;
revoke execute on function public.konto_loeschen() from public, anon;
grant execute on function public.konto_loeschen() to authenticated;
