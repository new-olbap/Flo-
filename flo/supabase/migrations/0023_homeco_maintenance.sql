-- Homeco Maintenance — équipements par site et échéances d'entretien, rappel un mois avant,
-- demandes d'entretien / SAV (sans réservation en ligne), catalogue d'articles importé d'Excel,
-- domicile des techniciens et créneaux libres pour choisir le bon technicien.
-- À coller dans Supabase > SQL Editor > Run (une seule fois, après 0022).

-- ===== Équipements : un client peut en avoir plusieurs, sur plusieurs sites =====
create table public.equipments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  customer_id uuid not null,
  name text not null check (length(trim(name)) between 2 and 120),      -- ex. « Pompe à chaleur air-eau »
  model text check (length(model) <= 120),                               -- marque et modèle
  serial text check (length(serial) <= 80),
  site text check (length(site) <= 300),                                 -- adresse d'intervention ; vide = adresse du client
  installed_on date,
  last_service_on date,
  interval_months smallint check (interval_months between 1 and 120),   -- vide = pas d'entretien périodique
  next_due_on date,                                                      -- l'échéance enregistrée (celle qui déclenche le rappel)
  notes text check (length(notes) <= 2000),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (customer_id, organization_id) references public.customers (id, organization_id) on delete cascade
);
create index on public.equipments (organization_id, next_due_on);
create index on public.equipments (customer_id);

-- Un rendez-vous peut porter sur un équipement ; supprimer l'équipement laisse le rendez-vous.
alter table public.appointments add column equipment_id uuid;
alter table public.appointments add foreign key (equipment_id, organization_id)
  references public.equipments (id, organization_id) on delete set null (equipment_id);
create index on public.appointments (equipment_id);

alter table public.equipments enable row level security;
create policy "équipe lit les équipements" on public.equipments
  for select to authenticated using (public.is_member(organization_id));
create policy "équipe ajoute des équipements" on public.equipments
  for insert to authenticated with check (public.is_member(organization_id));
create policy "équipe modifie les équipements" on public.equipments
  for update to authenticated using (public.is_member(organization_id)) with check (public.is_member(organization_id));
create policy "owner/admin suppriment les équipements" on public.equipments
  for delete to authenticated using (public.has_role(organization_id, array['owner', 'admin']::public.member_role[]));

-- ===== Rappel au client un mois avant l'échéance (SMS et/ou e-mail), une fois par échéance =====
-- Même interrupteur que les autres messages automatiques (organizations.sms_reminders, Paramètres).
-- Pas de rappel si un rendez-vous est déjà prévu sur l'équipement ; une échéance déplacée donne un nouveau rappel.
create table public.equipment_notices (
  equipment_id uuid not null references public.equipments (id) on delete cascade,
  due_on date not null,
  sent_at timestamptz not null default now(),
  primary key (equipment_id, due_on)
);
alter table public.equipment_notices enable row level security; -- aucune politique : seulement par les fonctions

create function public.equipment_reminders_due(p_secret text)
returns table (equipment_id uuid, due_on date, org_name text, org_phone text, equipment text, site text, first_name text, phone text, email text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.cron_check(p_secret);
  return query
  select e.id, e.next_due_on, o.name, o.phone, e.name, coalesce(nullif(trim(e.site), ''), c.address), c.first_name, c.phone, c.email
    from public.equipments e
    join public.customers c on c.id = e.customer_id and c.archived_at is null
    join public.organizations o on o.id = e.organization_id and o.sms_reminders
   where e.archived_at is null and e.next_due_on is not null
     -- échéance le 15 juin → message à partir du 15 mai (et pas pour une échéance déjà passée)
     and e.next_due_on between (now() at time zone o.timezone)::date
                           and ((now() at time zone o.timezone)::date + interval '1 month')::date
     and (c.phone is not null or c.email is not null)
     and not public.is_demo_org(o.id)
     and not exists (select 1 from public.appointments a
                      where a.equipment_id = e.id and a.status <> 'cancelled' and a.starts_at >= now())
     and not exists (select 1 from public.equipment_notices n where n.equipment_id = e.id and n.due_on = e.next_due_on)
   limit 1000;
end;
$$;

create function public.equipment_reminders_sent(p_secret text, p_rows json) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  perform public.cron_check(p_secret);
  insert into public.equipment_notices (equipment_id, due_on)
  select r.equipment_id, r.due_on from json_to_recordset(p_rows) as r(equipment_id uuid, due_on date)
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- ===== Demandes d'entretien ou de SAV (les installations se prennent par téléphone) =====
alter table public.requests
  add column kind text check (kind in ('entretien', 'sav')),
  add column site text check (length(site) <= 300),
  add column equipment text check (length(equipment) <= 200),
  add column equipment_id uuid;
alter table public.requests add foreign key (equipment_id, organization_id)
  references public.equipments (id, organization_id) on delete set null (equipment_id);

-- Formulaire public (lien de l'entreprise) : une demande à traiter, jamais un rendez-vous.
create function public.public_request(
  p_slug text, p_kind text, p_first text, p_last text, p_phone text, p_email text, p_site text, p_equipment text, p_message text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare org uuid; cust uuid; req uuid; em text; ph text;
begin
  select o.id into org from public.organizations o where o.slug = p_slug and o.booking_enabled and not public.is_demo_org(o.id);
  if org is null then raise exception using errcode = 'P0002', message = 'formulaire introuvable'; end if;

  em := nullif(lower(trim(coalesce(p_email, ''))), '');
  ph := nullif(trim(coalesce(p_phone, '')), '');
  if coalesce(p_kind, '') not in ('entretien', 'sav') then raise exception using errcode = '22023', message = 'type'; end if;
  if coalesce(trim(p_last), '') = '' or length(p_last) > 80 or length(coalesce(p_first, '')) > 80 then
    raise exception using errcode = '22023', message = 'nom'; end if;
  if ph is null or ph !~ '^[0-9+(). -]{6,30}$' then raise exception using errcode = '22023', message = 'téléphone'; end if;
  if em is not null and (length(em) > 254 or em !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') then
    raise exception using errcode = '22023', message = 'e-mail'; end if;
  if length(trim(coalesce(p_message, ''))) not between 3 and 2000 or length(coalesce(p_site, '')) > 300 or length(coalesce(p_equipment, '')) > 200 then
    raise exception using errcode = '22023', message = 'texte'; end if;

  -- Anti-abus : 30 demandes en ligne par heure et par entreprise au maximum.
  if (select count(*) from public.requests r where r.organization_id = org and r.source = 'booking' and r.created_at > now() - interval '1 hour') >= 30 then
    raise exception using errcode = 'FL002', message = 'trop de demandes'; end if;

  -- Client déjà connu (même e-mail ou même téléphone) : on le réutilise sans modifier sa fiche.
  select c.id into cust from public.customers c
   where c.organization_id = org and ((em is not null and lower(c.email) = em) or public.phone_key(c.phone) = public.phone_key(ph))
   order by c.created_at limit 1;
  if cust is null then
    insert into public.customers (organization_id, kind, first_name, last_name, phone, email, address)
    values (org, 'prospect', nullif(trim(p_first), ''), trim(p_last), ph, em, nullif(trim(coalesce(p_site, '')), ''))
    returning id into cust;
  elsif (select count(*) from public.requests r where r.customer_id = cust and r.status = 'new') >= 3 then
    raise exception using errcode = 'FL002', message = 'trop de demandes en attente pour ce contact';
  end if;

  insert into public.requests (organization_id, customer_id, source, message, kind, site, equipment)
  values (org, cust, 'booking', trim(p_message), p_kind, nullif(trim(coalesce(p_site, '')), ''), nullif(trim(coalesce(p_equipment, '')), ''))
  returning id into req;
  return req;
end;
$$;

-- ===== Catalogue d'articles (importé du fichier Excel ; c'est lui qui fait foi pour les devis) =====
create table public.articles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  reference text check (length(reference) <= 80),
  designation text not null check (length(trim(designation)) between 1 and 300),
  brand text check (length(brand) <= 80),
  unit_cents int check (unit_cents between 0 and 100000000),  -- prix de vente HT
  cost_cents int check (cost_cents between 0 and 100000000),  -- prix d'achat HT (jamais montré au client)
  created_at timestamptz not null default now()
);
create index on public.articles (organization_id);

alter table public.articles enable row level security;
create policy "équipe lit le catalogue" on public.articles
  for select to authenticated using (public.is_member(organization_id));
create policy "owner/admin gèrent le catalogue" on public.articles
  for all to authenticated
  using (public.has_role(organization_id, array['owner', 'admin']::public.member_role[]))
  with check (public.has_role(organization_id, array['owner', 'admin']::public.member_role[]));

-- Remplace tout le catalogue de l'entreprise d'un coup (tout ou rien). Droits vérifiés par les politiques.
create function public.catalog_replace(p_rows json) returns int
language plpgsql set search_path = '' as $$
declare org uuid; n int;
begin
  select m.organization_id into org from public.memberships m where m.user_id = auth.uid() limit 1;
  if org is null or not public.has_role(org, array['owner', 'admin']::public.member_role[]) then
    raise exception using errcode = '42501', message = 'seuls le propriétaire et les administrateurs importent le catalogue';
  end if;
  if json_array_length(p_rows) not between 1 and 20000 then raise exception using errcode = '22023', message = 'catalogue vide ou trop grand'; end if;
  delete from public.articles where organization_id = org;
  insert into public.articles (organization_id, reference, designation, brand, unit_cents, cost_cents)
  select org, nullif(trim(r.reference), ''), trim(r.designation), nullif(trim(r.brand), ''), r.unit_cents, r.cost_cents
    from json_to_recordset(p_rows) as r(reference text, designation text, brand text, unit_cents int, cost_cents int);
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Recherche pendant la saisie d'un devis : tous les mots tapés, sans tenir compte des accents ni des majuscules.
create function public.search_articles(p_q text) returns setof public.articles
language sql stable set search_path = '' as $$
  select a.* from public.articles a
   where length(trim(coalesce(p_q, ''))) >= 2
     and not exists (
       select 1 from unnest(string_to_array(lower(trim(p_q)), ' ')) w
        where w <> '' and translate(lower(concat_ws(' ', a.reference, a.designation, a.brand)), 'àâäéèêëîïôöùûüç', 'aaaeeeeiioouuuc')
                          not like '%' || translate(replace(replace(w, '%', ''), '_', ''), 'àâäéèêëîïôöùûüç', 'aaaeeeeiioouuuc') || '%')
   order by a.designation
   limit 12;
$$;

-- ===== Domicile des techniciens (point de départ de leur journée) =====
-- Donnée personnelle : visible seulement par la personne elle-même, le propriétaire et les administrateurs.
create table public.staff_homes (
  organization_id uuid not null,
  user_id uuid not null,
  address text not null check (length(trim(address)) between 5 and 300),
  primary key (organization_id, user_id),
  foreign key (organization_id, user_id) references public.memberships (organization_id, user_id) on delete cascade
);
alter table public.staff_homes enable row level security;
create policy "domicile : soi-même ou owner/admin" on public.staff_homes
  for all to authenticated
  using (public.is_member(organization_id) and (user_id = auth.uid() or public.has_role(organization_id, array['owner', 'admin']::public.member_role[])))
  with check (public.is_member(organization_id) and (user_id = auth.uid() or public.has_role(organization_id, array['owner', 'admin']::public.member_role[])));

-- ===== Créneaux libres de chaque technicien (pour choisir le bon technicien) =====
-- Mêmes règles que la réservation : horaires, absences, rendez-vous et agendas existants ; pas de 30 minutes.
create function public.free_slots(p_from date, p_days int, p_minutes int)
returns table (user_id uuid, slot_day date, slot_time text)
language plpgsql stable security definer set search_path = '' as $$
declare org uuid; tz text;
begin
  select m.organization_id into org from public.memberships m where m.user_id = auth.uid() limit 1;
  if org is null then raise exception using errcode = '42501', message = 'aucune entreprise'; end if;
  if p_minutes is null or p_minutes not between 15 and 720 then raise exception using errcode = '22023', message = 'durée invalide'; end if;
  select o.timezone into tz from public.organizations o where o.id = org;
  return query
  with days as (
    select (p_from + g)::date as d from generate_series(0, least(greatest(p_days, 1), 14) - 1) g
  ), cand as (
    select r.user_id, dd.d, ts as local_start
      from days dd
      join public.availability_rules r on r.organization_id = org and r.weekday = extract(isodow from dd.d)
     cross join lateral generate_series(dd.d + r.start_time, dd.d + r.end_time - make_interval(mins => p_minutes), interval '30 minutes') ts
  )
  select c.user_id, c.d, to_char(c.local_start, 'HH24:MI')
    from cand c
   where (c.local_start at time zone tz) > now()
     and not exists (select 1 from public.time_off t
                      where t.organization_id = org and t.user_id = c.user_id and c.d between t.starts_on and t.ends_on)
     and not exists (select 1 from public.appointments a
                      where a.staff_id = c.user_id and a.status <> 'cancelled'
                        and tstzrange(a.starts_at, a.ends_at) && tstzrange(c.local_start at time zone tz, (c.local_start + make_interval(mins => p_minutes)) at time zone tz))
     and not exists (select 1 from public.busy_blocks b
                      where b.user_id = c.user_id and b.organization_id = org
                        and tstzrange(b.starts_at, b.ends_at) && tstzrange(c.local_start at time zone tz, (c.local_start + make_interval(mins => p_minutes)) at time zone tz))
   order by 2, 3, 1;
end;
$$;

-- Démo publique : lecture seule ici aussi (voir 0013).
do $$
declare t text;
begin
  foreach t in array array['equipments', 'articles', 'staff_homes'] loop
    execute format('create policy "démo : pas d''ajout" on public.%I as restrictive for insert to authenticated with check (not public.is_demo_visit())', t);
    execute format('create policy "démo : pas de modification" on public.%I as restrictive for update to authenticated using (not public.is_demo_visit())', t);
    execute format('create policy "démo : pas de suppression" on public.%I as restrictive for delete to authenticated using (not public.is_demo_visit())', t);
  end loop;
end $$;

revoke execute on function public.equipment_reminders_due(text) from public;
revoke execute on function public.equipment_reminders_sent(text, json) from public;
revoke execute on function public.public_request(text, text, text, text, text, text, text, text, text) from public;
revoke execute on function public.catalog_replace(json) from public, anon;
revoke execute on function public.search_articles(text) from public, anon;
revoke execute on function public.free_slots(date, int, int) from public, anon;
grant execute on function public.equipment_reminders_due(text) to anon;
grant execute on function public.equipment_reminders_sent(text, json) to anon;
grant execute on function public.public_request(text, text, text, text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.catalog_replace(json) to authenticated;
grant execute on function public.search_articles(text) to authenticated;
grant execute on function public.free_slots(date, int, int) to authenticated;
