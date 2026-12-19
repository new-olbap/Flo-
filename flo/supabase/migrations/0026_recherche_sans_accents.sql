-- HOMECO — Recherche sans tenir compte des accents ni des majuscules (« judaique » trouve « Judaïque »).
-- À coller dans Supabase > SQL Editor > Run (une seule fois, après 0025), AVANT de fusionner la PR.

create extension if not exists unaccent with schema extensions;

-- « Hélène BŒUF » → « helene boeuf ». Déclarée immuable pour servir dans les colonnes calculées (le dictionnaire est fixé).
create function public.plain(t text) returns text language sql immutable parallel safe set search_path = '' as $$
  select lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(t, '')))
$$;

-- Texte de recherche tenu à jour par Postgres ; le téléphone y figure aussi sans espaces (« 0556 » trouve « 05 56 … »).
alter table public.customers add column search_key text generated always as (public.plain(
  coalesce(first_name, '') || ' ' || coalesce(last_name, '') || ' ' || coalesce(email, '') || ' ' || coalesce(phone, '') || ' '
  || replace(coalesce(phone, ''), ' ', '') || ' ' || coalesce(address, ''))) stored;
alter table public.equipments add column search_key text generated always as (public.plain(
  name || ' ' || coalesce(model, '') || ' ' || coalesce(serial, '') || ' ' || coalesce(site, ''))) stored;
alter table public.interventions add column search_key text generated always as (public.plain(report)) stored;
