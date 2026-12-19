-- Test de la facture d'intervention sans devis : à coller dans Supabase > SQL Editor > Run APRÈS la migration 0025.
-- Tout s'annule à la fin. Résultat attendu : « OK : facture SAV vérifiée ».
do $test$
declare
  alice constant uuid := '00000000-0000-0000-0000-0000000000ae';
  bob   constant uuid := '00000000-0000-0000-0000-0000000000be';
  l     constant jsonb := '[{"label":"Dépannage chaudière","qty":1,"unit_cents":9000},{"label":"Thermocouple","qty":2,"unit_cents":2550}]';
  a uuid; c uuid; q uuid; rdv uuid; rdvq uuid; f uuid; av uuid; f2 uuid;
begin
  delete from auth.users where id in (alice, bob);
  begin
    insert into auth.users (id, email) values (alice, 'ae@test.flo'), (bob, 'be@test.flo');
    update public.flo_reglages set code_obligatoire = false, demo_user = null;
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', alice)::text, true);
    a := public.create_organization('SAV Alice', 'Maintenance', null);
    insert into public.customers (organization_id, last_name) values (a, 'Martin') returning id into c;
    insert into public.appointments (organization_id, customer_id, staff_id, starts_at, ends_at)
      values (a, c, alice, now() - interval '1 day', now() - interval '23 hours') returning id into rdv;

    -- Facture du rendez-vous, une seule fois ; lignes et échéance vérifiées
    f := public.invoice_from_appointment(rdv, 'Dépannage', l, 20, current_date + 30);
    assert (select number = 1 and appointment_id = rdv and quote_id is null and customer_id = c and tva_pct = 20
              and service_date = (now() - interval '1 day')::date from public.invoices where id = f), 'facture SAV mal créée';
    begin perform public.invoice_from_appointment(rdv, 'Encore', l, 20, current_date); raise exception 'rendez-vous facturé deux fois';
    exception when unique_violation then null; end;
    begin perform public.invoice_from_appointment(rdv, 'X', l, 20, current_date); raise exception 'titre trop court accepté';
    exception when sqlstate 'FL015' then null; end;
    begin perform public.invoice_from_appointment(rdv, 'Dépannage', '[{"label":"x","qty":-1,"unit_cents":100}]', 20, current_date);
      raise exception 'quantité négative acceptée'; exception when sqlstate 'FL015' then null; end;
    begin perform public.invoice_from_appointment(rdv, 'Dépannage', '[{"label":"x","qty":1,"unit_cents":10.5}]', 20, current_date);
      raise exception 'centimes non entiers acceptés'; exception when sqlstate 'FL015' then null; end;
    begin perform public.invoice_from_appointment(rdv, 'Dépannage', l, 7, current_date); raise exception 'TVA à 7 acceptée';
    exception when sqlstate 'FL015' then null; end;

    -- Avoir : le rendez-vous redevient facturable
    av := public.credit_invoice(f);
    assert (select appointment_id is null from public.invoices where id = f), 'rendez-vous toujours rattaché à la facture annulée';
    f2 := public.invoice_from_appointment(rdv, 'Dépannage', l, 20, current_date);
    assert (select number from public.invoices where id = f2) = 3, 'rendez-vous non refacturable après avoir';

    -- Rendez-vous avec devis : on facture le devis, pas le rendez-vous
    insert into public.quotes (organization_id, customer_id, title, lines, valid_until) values (a, c, 'Devis', l, current_date + 30) returning id into q;
    insert into public.appointments (organization_id, customer_id, staff_id, starts_at, ends_at, quote_id)
      values (a, c, alice, now() - interval '2 days', now() - interval '47 hours', q) returning id into rdvq;
    begin perform public.invoice_from_appointment(rdvq, 'Dépannage', l, 20, current_date); raise exception 'rendez-vous avec devis facturé';
    exception when sqlstate 'FL014' then null; end;

    -- « Pas à facturer » : un membre le note sur le rendez-vous
    update public.appointments set no_invoice = true where id = rdvq;
    assert (select no_invoice from public.appointments where id = rdvq), 'pas à facturer non noté';

    -- Ni insertion directe, ni facture d'une autre entreprise
    begin
      insert into public.invoices (organization_id, number, customer_id, seller, buyer, title, lines, tva_pct, issued_on, service_date, due_on)
        values (a, 99, c, '{}', '{}', 'x', l, 0, current_date, current_date, current_date);
      raise exception 'facture insérée directement';
    exception when insufficient_privilege then null;
    end;
    perform set_config('request.jwt.claims', json_build_object('sub', bob)::text, true);
    perform public.create_organization('Bureau Bob', 'Maintenance', null);
    begin perform public.invoice_from_appointment(rdv, 'Dépannage', l, 20, current_date); raise exception 'Bob facture le rendez-vous d''Alice';
    exception when insufficient_privilege then null; end;

    reset role;
    raise exception using errcode = 'FL000';
  exception when sqlstate 'FL000' then null;
  end;
end
$test$;

select 'OK : facture SAV vérifiée (aucune donnée de test conservée)' as resultat;
