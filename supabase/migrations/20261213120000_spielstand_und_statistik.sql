-- Legenden der Tiefe: Spielstände und sparsame Nutzungsstatistik.
-- Jede Zeile gehört einem Konto (auth.users, auch anonym). Row Level Security: nur das eigene Konto liest und schreibt.
-- Keine IP-Adressen, keine Gerätekennungen, keine Browserkennung.

-- Ein Spieler (Profil) eines Kontos. Der Stand ist das Profil aus src/speicher.js ohne Namen.
create table public.spielstaende (
  konto uuid not null default auth.uid() references auth.users (id) on delete cascade,
  profil text not null check (profil ~ '^[a-z0-9]{4,24}$'),
  name text not null check (char_length(name) between 1 and 14),
  stand jsonb not null check (jsonb_typeof(stand) = 'object' and pg_column_size(stand) < 32768),
  -- Zeitpunkt der letzten Änderung am Gerät (ms seit 1970). Der neuere Stand gewinnt.
  geaendert bigint not null check (geaendert > 0),
  geloescht boolean not null default false,
  primary key (konto, profil)
);

-- Ein älterer Stand überschreibt nie einen neueren (etwa von einem Gerät, das lange ohne Netz war).
create function public.spielstand_nur_neuer() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if new.geaendert <= old.geaendert then
    return null;
  end if;
  return new;
end;
$$;
create trigger spielstand_nur_neuer before update on public.spielstaende
  for each row execute function public.spielstand_nur_neuer();
revoke execute on function public.spielstand_nur_neuer() from public, anon, authenticated;

-- Eine Spielsitzung: von der Wahl eines Spielers bis zum Verlassen oder Weglegen des Geräts.
create table public.sitzungen (
  id uuid primary key,
  konto uuid not null default auth.uid() references auth.users (id) on delete cascade,
  profil text not null check (char_length(profil) <= 24),
  beginn timestamptz not null,
  ende timestamptz not null,
  dauer_s integer generated always as (greatest(0, extract(epoch from (ende - beginn)))::integer) stored,
  geraet text not null check (geraet in ('handy', 'tablet', 'computer')),
  check (ende >= beginn and ende - beginn < interval '1 day')
);
create index sitzungen_konto_beginn on public.sitzungen (konto, beginn);

-- Ereignisse beim Angeln: Fang (verkauft oder freigelassen), Schnurriss, ins Wasser gefallen.
create table public.ereignisse (
  id uuid primary key,
  konto uuid not null default auth.uid() references auth.users (id) on delete cascade,
  sitzung uuid references public.sitzungen (id) on delete set null,
  profil text not null check (char_length(profil) <= 24),
  zeit timestamptz not null,
  art text not null check (art in ('fang', 'schnurriss', 'reingefallen')),
  fisch text check (char_length(fisch) <= 40),
  kg numeric(8, 2) check (kg >= 0 and kg < 10000),
  platz text check (char_length(platz) <= 40),
  ausgang text check (ausgang in ('verkauft', 'freigelassen')),
  check ((art = 'fang') = (ausgang is not null))
);
create index ereignisse_konto_zeit on public.ereignisse (konto, zeit);
create index ereignisse_sitzung on public.ereignisse (sitzung);

alter table public.spielstaende enable row level security;
alter table public.sitzungen enable row level security;
alter table public.ereignisse enable row level security;

-- Spielstände: eigene lesen, anlegen, ändern. Gelöscht wird über geloescht = true, damit andere Geräte es erfahren.
create policy "eigene Spielstände lesen" on public.spielstaende for select to authenticated
  using ((select auth.uid()) = konto);
create policy "eigene Spielstände anlegen" on public.spielstaende for insert to authenticated
  with check ((select auth.uid()) = konto);
create policy "eigene Spielstände ändern" on public.spielstaende for update to authenticated
  using ((select auth.uid()) = konto) with check ((select auth.uid()) = konto);

-- Sitzungen: eigene lesen, anlegen, verlängern (Ende wird nachgetragen).
create policy "eigene Sitzungen lesen" on public.sitzungen for select to authenticated
  using ((select auth.uid()) = konto);
create policy "eigene Sitzungen anlegen" on public.sitzungen for insert to authenticated
  with check ((select auth.uid()) = konto);
create policy "eigene Sitzungen verlängern" on public.sitzungen for update to authenticated
  using ((select auth.uid()) = konto) with check ((select auth.uid()) = konto);

-- Ereignisse: eigene lesen und anlegen, nicht ändern.
create policy "eigene Ereignisse lesen" on public.ereignisse for select to authenticated
  using ((select auth.uid()) = konto);
create policy "eigene Ereignisse anlegen" on public.ereignisse for insert to authenticated
  with check ((select auth.uid()) = konto and (sitzung is null or exists (
    select 1 from public.sitzungen s where s.id = sitzung and s.konto = (select auth.uid()))));

-- Spielzeit je Tag und Spieler (Zeitzone Wien), mit den Rechten des Aufrufers: zeigt nur eigene Sitzungen.
create view public.spielzeit_je_tag with (security_invoker = true) as
  select konto, profil, (beginn at time zone 'Europe/Vienna')::date as tag,
    count(*) as sitzungen, sum(dauer_s) as sekunden
  from public.sitzungen
  group by konto, profil, (beginn at time zone 'Europe/Vienna')::date;

-- anon (ohne Anmeldung) bekommt nichts. Angemeldet (auch anonym angemeldet) nur, was die Richtlinien erlauben.
revoke all on public.spielstaende, public.sitzungen, public.ereignisse, public.spielzeit_je_tag from anon;
revoke all on public.spielstaende, public.sitzungen, public.ereignisse, public.spielzeit_je_tag from authenticated;
grant select, insert, update on public.spielstaende to authenticated;
grant select, insert, update on public.sitzungen to authenticated;
grant select, insert on public.ereignisse to authenticated;
grant select on public.spielzeit_je_tag to authenticated;
