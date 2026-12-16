-- FLO — Devis signés en ligne par le client, factures, assurance professionnelle.
-- À coller dans Supabase > SQL Editor > Run (une seule fois, après 0020).

-- Assurance (décennale / RC pro) : obligatoire sur les devis et factures des métiers du bâtiment.
alter table public.organizations add column insurance text check (length(insurance) <= 300);

-- ===== Devis signé en ligne : lien secret /d/<jeton> envoyé au client =====
alter table public.quotes
  add column client_token text unique not null default replace(gen_random_uuid()::text, '-', ''), -- 122 bits aléatoires
  add column sent_at timestamptz;

-- Entreprise du compte de démonstration : ses devis ne se signent pas en ligne.
create function public.is_demo_org(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m join public.flo_reglages r on r.demo_user = m.user_id where m.organization_id = org);
$$;
revoke execute on function public.is_demo_org(uuid) from public, anon, authenticated;

create function public.client_quote(p_token text) returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'number', q.number, 'title', q.title, 'lines', q.lines, 'tva_pct', q.tva_pct, 'valid_until', q.valid_until, 'notes', q.notes,
    'status', q.status, 'signer_name', q.signer_name, 'signature', q.signature, 'signed_at', q.signed_at, 'created_at', q.created_at,
    'org', json_build_object('name', o.name, 'trade', o.trade, 'address', o.address, 'siret', o.siret, 'insurance', o.insurance, 'phone', o.phone, 'timezone', o.timezone),
    'client', json_build_object('first_name', c.first_name, 'last_name', c.last_name, 'address', c.address, 'phone', c.phone, 'email', c.email),
    'can_sign', q.status = 'pending' and q.signature is null and q.valid_until >= (now() at time zone o.timezone)::date)
    from public.quotes q
    join public.organizations o on o.id = q.organization_id
    join public.customers c on c.id = q.customer_id
   where p_token ~ '^[0-9a-f]{32}$' and q.client_token = p_token;
$$;

-- Le client signe « Bon pour accord » : seulement un devis en attente, non signé, encore valable.
create function public.client_sign_quote(p_token text, p_name text, p_signature text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_token !~ '^[0-9a-f]{32}$' or length(trim(coalesce(p_name, ''))) not between 1 and 120
     or coalesce(p_signature, '') not like 'data:image/png;base64,%' or length(p_signature) > 300000 then
    return false;
  end if;
  update public.quotes q set status = 'accepted', signer_name = trim(p_name), signature = p_signature
    from public.organizations o
   where o.id = q.organization_id and q.client_token = p_token and q.status = 'pending' and q.signature is null
     and q.valid_until >= (now() at time zone o.timezone)::date and not public.is_demo_org(q.organization_id);
  return found;
end;
$$;

revoke execute on function public.client_quote(text) from public;
revoke execute on function public.client_sign_quote(text, text, text) from public;
grant execute on function public.client_quote(text) to anon, authenticated;
grant execute on function public.client_sign_quote(text, text, text) to anon, authenticated;

-- ===== Factures : créées depuis un devis accepté, numérotées sans trou, non modifiables (sauf la date de paiement) =====
-- Vendeur et client sont recopiés à l'émission : la facture reste telle qu'émise, et se garde 10 ans
-- même si le client est supprimé (obligation comptable).
create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  number int not null,
  quote_id uuid unique references public.quotes (id) on delete set null,
  customer_id uuid references public.customers (id) on delete set null,
  seller jsonb not null,
  buyer jsonb not null,
  title text not null,
  lines jsonb not null,
  tva_pct numeric(4, 2) not null,
  issued_on date not null,
  service_date date not null,
  due_on date not null check (due_on >= issued_on),
  paid_on date,
  created_at timestamptz not null default now(),
  unique (organization_id, number)
);
create index on public.invoices (organization_id, number desc);

create function public.lock_invoice() returns trigger language plpgsql set search_path = '' as $$
begin
  if (to_jsonb(new) - 'paid_on' - 'customer_id' - 'quote_id') is distinct from (to_jsonb(old) - 'paid_on' - 'customer_id' - 'quote_id') then
    raise exception using errcode = '42501', message = 'une facture émise ne se modifie pas (seule la date de paiement)';
  end if;
  return new;
end;
$$;
create trigger verrou before update on public.invoices for each row execute function public.lock_invoice();

-- Seule façon de créer une facture (pas d'insertion directe) : depuis un devis accepté de mon entreprise. Renvoie son id.
create function public.invoice_from_quote(p_quote uuid, p_service_date date, p_due_on date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare q public.quotes; o public.organizations; c public.customers; today date; inv uuid;
begin
  select * into q from public.quotes where id = p_quote;
  if not found or not public.is_member(q.organization_id) or public.is_demo_visit() then
    raise exception using errcode = '42501', message = 'devis introuvable';
  end if;
  if q.status <> 'accepted' then
    raise exception using errcode = 'FL010', message = 'seul un devis accepté devient une facture';
  end if;
  select * into o from public.organizations where id = q.organization_id;
  select * into c from public.customers where id = q.customer_id;
  today := (now() at time zone o.timezone)::date;
  perform pg_advisory_xact_lock(hashtext('facture:' || o.id)); -- numéros sans trou ni doublon
  insert into public.invoices (organization_id, number, quote_id, customer_id, seller, buyer, title, lines, tva_pct, issued_on, service_date, due_on)
  values (o.id, coalesce((select max(i.number) from public.invoices i where i.organization_id = o.id), 0) + 1, q.id, c.id,
          jsonb_build_object('name', o.name, 'trade', o.trade, 'address', o.address, 'siret', o.siret, 'insurance', o.insurance),
          jsonb_build_object('name', nullif(concat_ws(' ', c.first_name, c.last_name), ''), 'address', c.address),
          q.title, q.lines, q.tva_pct, today, coalesce(p_service_date, today), coalesce(p_due_on, today))
  returning id into inv;
  return inv;
end;
$$;
revoke execute on function public.invoice_from_quote(uuid, date, date) from public, anon;
grant execute on function public.invoice_from_quote(uuid, date, date) to authenticated;

alter table public.invoices enable row level security;
create policy "équipe lit les factures" on public.invoices
  for select to authenticated using (public.is_member(organization_id));
create policy "équipe note le paiement" on public.invoices
  for update to authenticated using (public.is_member(organization_id)) with check (public.is_member(organization_id));
-- Ni insertion directe (voir invoice_from_quote) ni suppression : une facture émise reste (une erreur se corrige par un avoir).
create policy "démo : pas de modification" on public.invoices as restrictive for update to authenticated using (not public.is_demo_visit());
