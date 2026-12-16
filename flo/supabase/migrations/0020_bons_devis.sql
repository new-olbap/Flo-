-- FLO — Bons d'intervention signés et devis.
-- À coller dans Supabase > SQL Editor > Run (une seule fois, après 0019).

-- SIRET affiché sur les bons et les devis.
alter table public.organizations add column siret text check (siret ~ '^[0-9]{14}$');

-- La signature est horodatée par la base, pas par le navigateur (preuve de la date).
create function public.stamp_signature() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.signature is not null and (tg_op = 'INSERT' or old.signature is null) then new.signed_at := now(); end if;
  if new.signature is null then new.signed_at := null; end if;
  return new;
end;
$$;

-- Bon d'intervention : un par rendez-vous, signé par le client sur le téléphone. Non modifiable une fois créé.
alter table public.appointments add unique (id, organization_id);
create table public.interventions (
  appointment_id uuid primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  report text not null check (length(trim(report)) between 1 and 4000),
  signer_name text not null check (length(trim(signer_name)) between 1 and 120),
  signature text not null check (signature like 'data:image/png;base64,%' and length(signature) <= 300000),
  signed_at timestamptz,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  foreign key (appointment_id, organization_id) references public.appointments (id, organization_id) on delete cascade
);
create trigger stamp before insert on public.interventions for each row execute function public.stamp_signature();

-- Devis : numéro par entreprise (1, 2, 3…), lignes [{label, qty, unit_cents}], accepté par signature ou à la main.
create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  number int not null,
  customer_id uuid not null,
  title text not null check (length(trim(title)) between 2 and 200),
  lines jsonb not null check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) between 1 and 30 and length(lines::text) <= 20000),
  tva_pct numeric(4, 2) not null default 0 check (tva_pct between 0 and 30),
  valid_until date not null,
  notes text check (length(notes) <= 2000),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'refused')),
  signer_name text check (length(signer_name) <= 120),
  signature text check (signature like 'data:image/png;base64,%' and length(signature) <= 300000),
  signed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (organization_id, number),
  check (signature is null or (status = 'accepted' and signer_name is not null)),
  foreign key (customer_id, organization_id) references public.customers (id, organization_id) on delete cascade
);
create index on public.quotes (organization_id, created_at desc);

create function public.number_quote() returns trigger language plpgsql set search_path = '' as $$
begin
  -- shortcut: deux devis créés à la même seconde dans la même entreprise → l'un échoue (numéro unique) et se recrée.
  new.number := coalesce((select max(q.number) from public.quotes q where q.organization_id = new.organization_id), 0) + 1;
  return new;
end;
$$;
create trigger numero before insert on public.quotes for each row execute function public.number_quote();
create trigger stamp before insert or update on public.quotes for each row execute function public.stamp_signature();

alter table public.interventions enable row level security;
alter table public.quotes enable row level security;

create policy "équipe lit les bons" on public.interventions
  for select to authenticated using (public.is_member(organization_id));
create policy "équipe crée des bons" on public.interventions
  for insert to authenticated with check (public.is_member(organization_id));
create policy "owner/admin suppriment les bons" on public.interventions
  for delete to authenticated using (public.has_role(organization_id, array['owner', 'admin']::public.member_role[]));

create policy "équipe lit les devis" on public.quotes
  for select to authenticated using (public.is_member(organization_id));
create policy "équipe crée des devis" on public.quotes
  for insert to authenticated with check (public.is_member(organization_id));
create policy "équipe modifie les devis non signés" on public.quotes
  for update to authenticated using (public.is_member(organization_id) and signature is null)
  with check (public.is_member(organization_id));
create policy "owner/admin suppriment les devis" on public.quotes
  for delete to authenticated using (public.has_role(organization_id, array['owner', 'admin']::public.member_role[]));

-- Démo publique : lecture seule ici aussi (voir 0013).
do $$
declare t text;
begin
  foreach t in array array['interventions', 'quotes'] loop
    execute format('create policy "démo : pas d''ajout" on public.%I as restrictive for insert to authenticated with check (not public.is_demo_visit())', t);
    execute format('create policy "démo : pas de modification" on public.%I as restrictive for update to authenticated using (not public.is_demo_visit())', t);
    execute format('create policy "démo : pas de suppression" on public.%I as restrictive for delete to authenticated using (not public.is_demo_visit())', t);
  end loop;
end $$;

-- Suppression d'un client (RGPD) : ses bons signés partent aussi ; ses devis partent avec lui (cascade).
create or replace function public.delete_customer(p_id uuid) returns void
language plpgsql set search_path = '' as $$
declare org uuid;
begin
  select c.organization_id into org from public.customers c where c.id = p_id;
  if org is null or not public.has_role(org, array['owner', 'admin']::public.member_role[]) then
    raise exception using errcode = '42501', message = 'seuls le propriétaire et les administrateurs suppriment un client';
  end if;
  delete from public.requests where customer_id = p_id;
  delete from public.interventions where appointment_id in (select a.id from public.appointments a where a.customer_id = p_id);
  update public.appointments set customer_id = null, notes = null where customer_id = p_id;
  delete from public.customers where id = p_id;
end;
$$;
