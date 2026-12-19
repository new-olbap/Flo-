-- HOMECO — Facture d'une intervention sans devis (SAV, dépannage) et « pas à facturer » (entretien sous contrat…).
-- À coller dans Supabase > SQL Editor > Run (une seule fois, après 0024).

alter table public.invoices add column appointment_id uuid unique references public.appointments (id) on delete set null;
alter table public.appointments add column no_invoice boolean not null default false; -- sort de « À facturer »

-- Une facture émise reste figée : seuls le paiement, l'envoi et les liens (client, devis, rendez-vous) bougent.
create or replace function public.lock_invoice() returns trigger language plpgsql set search_path = '' as $$
begin
  if (to_jsonb(new) - array['paid_on', 'sent_at', 'customer_id', 'quote_id', 'appointment_id'])
     is distinct from (to_jsonb(old) - array['paid_on', 'sent_at', 'customer_id', 'quote_id', 'appointment_id']) then
    raise exception using errcode = '42501', message = 'une facture émise ne se modifie pas (seule la date de paiement)';
  end if;
  return new;
end;
$$;

-- Facture d'un rendez-vous passé, sans devis : les lignes sont saisies par le bureau. Renvoie son id.
create function public.invoice_from_appointment(p_appointment uuid, p_title text, p_lines jsonb, p_tva numeric, p_due_on date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a public.appointments; o public.organizations; c public.customers; today date; inv uuid;
begin
  select * into a from public.appointments where id = p_appointment;
  if not found or not public.is_member(a.organization_id) or public.is_demo_visit() then
    raise exception using errcode = '42501', message = 'rendez-vous introuvable';
  end if;
  if a.customer_id is null or a.status = 'cancelled' then
    raise exception using errcode = 'FL013', message = 'rendez-vous annulé ou sans client';
  end if;
  if a.quote_id is not null then
    raise exception using errcode = 'FL014', message = 'ce rendez-vous a un devis : facturer le devis';
  end if;
  if length(trim(coalesce(p_title, ''))) not between 2 and 200 or p_tva not in (0, 5.5, 10, 20)
     or jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 30 or length(p_lines::text) > 20000
     or exists (select 1 from jsonb_array_elements(p_lines) l
                 where jsonb_typeof(l -> 'label') is distinct from 'string' or length(trim(l ->> 'label')) not between 1 and 300
                    or jsonb_typeof(l -> 'qty') is distinct from 'number' or (l ->> 'qty')::numeric not between 0.01 and 100000
                    or jsonb_typeof(l -> 'unit_cents') is distinct from 'number' or (l ->> 'unit_cents')::numeric not between 0 and 100000000
                    or (l ->> 'unit_cents')::numeric <> trunc((l ->> 'unit_cents')::numeric)) then
    raise exception using errcode = 'FL015', message = 'facture invalide';
  end if;
  select * into o from public.organizations where id = a.organization_id;
  select * into c from public.customers where id = a.customer_id;
  today := (now() at time zone o.timezone)::date;
  if p_due_on is null or p_due_on < today then
    raise exception using errcode = 'FL015', message = 'facture invalide';
  end if;
  perform pg_advisory_xact_lock(hashtext('facture:' || o.id)); -- même verrou que invoice_from_quote : numéros sans trou
  insert into public.invoices (organization_id, number, appointment_id, customer_id, seller, buyer, title, lines, tva_pct, issued_on, service_date, due_on)
  values (o.id, coalesce((select max(i.number) from public.invoices i where i.organization_id = o.id), 0) + 1, a.id, c.id,
          jsonb_build_object('name', o.name, 'trade', o.trade, 'address', o.address, 'siret', o.siret, 'insurance', o.insurance),
          jsonb_build_object('name', nullif(concat_ws(' ', c.first_name, c.last_name), ''), 'address', c.address),
          trim(p_title), p_lines, p_tva, today, (a.starts_at at time zone o.timezone)::date, p_due_on)
  returning id into inv;
  return inv;
end;
$$;
revoke execute on function public.invoice_from_appointment(uuid, text, jsonb, numeric, date) from public, anon;
grant execute on function public.invoice_from_appointment(uuid, text, jsonb, numeric, date) to authenticated;

-- Avoir : comme avant, et le rendez-vous peut ensuite être refacturé.
create or replace function public.credit_invoice(p_invoice uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare f public.invoices; tz text; inv uuid;
begin
  select * into f from public.invoices where id = p_invoice;
  if not found or not public.is_member(f.organization_id) or public.is_demo_visit() then
    raise exception using errcode = '42501', message = 'facture introuvable';
  end if;
  if f.credit_for is not null then raise exception using errcode = 'FL011', message = 'un avoir ne s''annule pas'; end if;
  if exists (select 1 from public.invoices a where a.credit_for = f.id) then
    raise exception using errcode = 'FL012', message = 'facture déjà annulée par un avoir';
  end if;
  select o.timezone into tz from public.organizations o where o.id = f.organization_id;
  perform pg_advisory_xact_lock(hashtext('facture:' || f.organization_id));
  insert into public.invoices (organization_id, number, credit_for, customer_id, seller, buyer, title, lines, tva_pct, issued_on, service_date, due_on)
  values (f.organization_id, (select max(i.number) from public.invoices i where i.organization_id = f.organization_id) + 1, f.id, f.customer_id,
          f.seller, f.buyer, 'Annulation de la facture n° ' || f.number || ' : ' || f.title, f.lines, f.tva_pct,
          (now() at time zone tz)::date, f.service_date, (now() at time zone tz)::date)
  returning id into inv;
  update public.invoices set quote_id = null, appointment_id = null where id = f.id;
  return inv;
end;
$$;
