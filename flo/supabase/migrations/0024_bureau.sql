-- Homeco Maintenance — le travail du bureau : qui a relancé quoi et quand (la relance sort de la liste 7 jours),
-- et devis lié à l'intervention (devis signé → intervention planifiée → facture).
-- À coller dans Supabase > SQL Editor > Run (une seule fois, après 0023).

-- ===== Relances faites : une ligne par relance (facture, devis, échéance d'entretien, prospect) =====
create table public.follow_ups (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  customer_id uuid not null,
  kind text not null check (kind in ('invoice', 'quote', 'quote_mail', 'equipment', 'prospect')),
  ref_id uuid not null,                                  -- la facture, le devis, l'équipement ou le prospect relancé
  done_by uuid default auth.uid() references auth.users (id) on delete set null,
  done_at timestamptz not null default now(),
  -- supprimer le client (RGPD) supprime ses relances
  foreign key (customer_id, organization_id) references public.customers (id, organization_id) on delete cascade
);
create index on public.follow_ups (organization_id, ref_id, done_at desc);

alter table public.follow_ups enable row level security;
create policy "équipe lit les relances" on public.follow_ups
  for select to authenticated using (public.is_member(organization_id));
create policy "équipe note ses relances" on public.follow_ups
  for insert to authenticated with check (public.is_member(organization_id) and done_by = auth.uid());
create policy "owner/admin suppriment les relances" on public.follow_ups
  for delete to authenticated using (public.has_role(organization_id, array['owner', 'admin']::public.member_role[]));
create policy "démo : pas d'ajout" on public.follow_ups as restrictive for insert to authenticated with check (not public.is_demo_visit());
create policy "démo : pas de suppression" on public.follow_ups as restrictive for delete to authenticated using (not public.is_demo_visit());

-- ===== Intervention planifiée depuis un devis signé ; supprimer le devis laisse le rendez-vous =====
alter table public.quotes add unique (id, organization_id);
alter table public.appointments add column quote_id uuid;
alter table public.appointments add foreign key (quote_id, organization_id)
  references public.quotes (id, organization_id) on delete set null (quote_id);
create index on public.appointments (quote_id);

notify pgrst, 'reload schema';
