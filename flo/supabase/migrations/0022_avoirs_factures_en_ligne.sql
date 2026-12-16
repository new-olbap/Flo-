-- FLO — Avoirs (annulation d'une facture), facture envoyée au client par lien, alerte quand un client signe un devis.
-- À coller dans Supabase > SQL Editor > Run (une seule fois, après 0021).

-- ===== Facture consultable par le client : lien secret /f/<jeton> =====
alter table public.invoices
  add column client_token text unique not null default replace(gen_random_uuid()::text, '-', ''), -- 122 bits aléatoires
  add column sent_at timestamptz,
  add column credit_for uuid unique references public.invoices (id); -- rempli sur un avoir : la facture qu'il annule

-- Une facture émise reste figée : seuls la date de paiement, la date d'envoi et les liens (client, devis) bougent.
create or replace function public.lock_invoice() returns trigger language plpgsql set search_path = '' as $$
begin
  if (to_jsonb(new) - array['paid_on', 'sent_at', 'customer_id', 'quote_id']) is distinct from (to_jsonb(old) - array['paid_on', 'sent_at', 'customer_id', 'quote_id']) then
    raise exception using errcode = '42501', message = 'une facture émise ne se modifie pas (seule la date de paiement)';
  end if;
  return new;
end;
$$;

create function public.client_invoice(p_token text) returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'number', f.number, 'title', f.title, 'lines', f.lines, 'tva_pct', f.tva_pct, 'seller', f.seller, 'buyer', f.buyer,
    'issued_on', f.issued_on, 'service_date', f.service_date, 'due_on', f.due_on, 'paid_on', f.paid_on,
    'credit_for', (select json_build_object('number', o.number, 'issued_on', o.issued_on) from public.invoices o where o.id = f.credit_for),
    'credited_by', (select json_build_object('number', a.number, 'issued_on', a.issued_on) from public.invoices a where a.credit_for = f.id),
    'timezone', g.timezone)
    from public.invoices f join public.organizations g on g.id = f.organization_id
   where p_token ~ '^[0-9a-f]{32}$' and f.client_token = p_token;
$$;
revoke execute on function public.client_invoice(text) from public;
grant execute on function public.client_invoice(text) to anon, authenticated;

-- ===== Avoir : annule entièrement une facture (même numérotation). Le devis peut ensuite être refacturé. =====
create function public.credit_invoice(p_invoice uuid) returns uuid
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
  perform pg_advisory_xact_lock(hashtext('facture:' || f.organization_id)); -- même verrou que invoice_from_quote
  insert into public.invoices (organization_id, number, credit_for, customer_id, seller, buyer, title, lines, tva_pct, issued_on, service_date, due_on)
  values (f.organization_id, (select max(i.number) from public.invoices i where i.organization_id = f.organization_id) + 1, f.id, f.customer_id,
          f.seller, f.buyer, 'Annulation de la facture n° ' || f.number || ' : ' || f.title, f.lines, f.tva_pct,
          (now() at time zone tz)::date, f.service_date, (now() at time zone tz)::date)
  returning id into inv;
  update public.invoices set quote_id = null where id = f.id; -- le devis peut être refacturé correctement
  return inv;
end;
$$;
revoke execute on function public.credit_invoice(uuid) from public, anon;
grant execute on function public.credit_invoice(uuid) to authenticated;

-- ===== Alerte : le client vient de signer son devis en ligne → e-mail au propriétaire et aux administrateurs =====
-- Appelée par le serveur de Flo juste après la signature, avec le secret CRON_SECRET (comme les tâches automatiques).
-- Une seule fois par devis, et seulement dans les 10 minutes qui suivent la signature.
alter table public.quotes add column alerted_at timestamptz;

create function public.quote_signed_alert(p_secret text, p_token text)
returns table (email text, org_name text, number int, title text, signer_name text, quote_id uuid)
language plpgsql security definer set search_path = '' as $$
declare q public.quotes;
begin
  perform public.cron_check(p_secret);
  update public.quotes x set alerted_at = now()
   where p_token ~ '^[0-9a-f]{32}$' and x.client_token = p_token and x.alerted_at is null
     and x.signature is not null and x.signed_at > now() - interval '10 minutes'
  returning * into q;
  if not found then return; end if;
  return query
    select u.email::text, o.name, q.number, q.title, q.signer_name, q.id
      from public.memberships m
      join auth.users u on u.id = m.user_id
      join public.organizations o on o.id = m.organization_id
     where m.organization_id = q.organization_id and m.role in ('owner', 'admin') and u.email is not null;
end;
$$;
revoke execute on function public.quote_signed_alert(text, text) from public;
grant execute on function public.quote_signed_alert(text, text) to anon, authenticated;
