-- Test des avoirs, des factures envoyées par lien et de l'alerte de signature : à coller dans Supabase > SQL Editor > Run
-- APRÈS la migration 0022. Tout le test s'annule à la fin. Résultat attendu : « OK : avoirs et alertes vérifiés ».
do $test$
declare
  alice constant uuid := '00000000-0000-0000-0000-0000000000a9';
  bob   constant uuid := '00000000-0000-0000-0000-0000000000b9';
  sig   constant text := 'data:image/png;base64,iVBORw0KGgo=';
  s     constant text := repeat('ab', 32);
  l     constant jsonb := '[{"label":"Chaudière","qty":1,"unit_cents":250000}]';
  a uuid; c uuid; q uuid; qtok text; f1 uuid; av uuid; f2 uuid; ftok text; n int;
begin
  delete from auth.users where id in (alice, bob);
  begin
    insert into auth.users (id, email) values (alice, 'a9@test.flo'), (bob, 'b9@test.flo');
    update public.flo_reglages set code_obligatoire = false, cron_secret = s, demo_user = null;
    set local role authenticated;

    perform set_config('request.jwt.claims', json_build_object('sub', alice)::text, true);
    a := public.create_organization('Chauffage Alice', null, null);
    insert into public.customers (organization_id, last_name) values (a, 'Durand') returning id into c;
    insert into public.quotes (organization_id, customer_id, title, lines, valid_until) values (a, c, 'Chaudière', l, current_date + 30) returning id, client_token into q, qtok;

    -- Alerte : seulement avec le secret, une fois, après la signature en ligne ; au propriétaire
    set local role anon;
    perform set_config('request.jwt.claims', '', true);
    assert public.client_sign_quote(qtok, 'M. Durand', sig), 'signature en ligne refusée';
    begin
      perform * from public.quote_signed_alert(repeat('cd', 32), qtok);
      raise exception 'alerte lue sans le bon secret';
    exception when insufficient_privilege then null;
    end;
    assert (select array_agg(email) from public.quote_signed_alert(s, qtok)) = array['a9@test.flo'], 'alerte : mauvais destinataires';
    assert (select count(*) from public.quote_signed_alert(s, qtok)) = 0, 'alerte envoyée deux fois';

    -- Facture puis avoir
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', alice)::text, true);
    f1 := public.invoice_from_quote(q, null, null);
    select client_token into ftok from public.invoices where id = f1;
    update public.invoices set sent_at = now() where id = f1;
    assert (select sent_at is not null from public.invoices where id = f1), 'date d''envoi non notée';
    av := public.credit_invoice(f1);
    assert (select number = 2 and credit_for = f1 and quote_id is null from public.invoices where id = av), 'avoir mal créé';
    assert (select quote_id is null from public.invoices where id = f1), 'devis toujours rattaché à la facture annulée';
    begin perform public.credit_invoice(f1); raise exception 'facture annulée deux fois'; exception when sqlstate 'FL012' then null; end;
    begin perform public.credit_invoice(av); raise exception 'avoir annulé'; exception when sqlstate 'FL011' then null; end;
    f2 := public.invoice_from_quote(q, null, null);
    assert (select number from public.invoices where id = f2) = 3, 'devis non refacturable après avoir';
    begin
      update public.invoices set credit_for = null where id = av;
      raise exception 'avoir détaché de sa facture';
    exception when insufficient_privilege then null;
    end;

    -- Le client lit sa facture avec le lien ; il voit qu'elle est annulée
    set local role anon;
    perform set_config('request.jwt.claims', '', true);
    assert (public.client_invoice(ftok) -> 'credited_by' ->> 'number')::int = 2, 'le client ne voit pas l''avoir';
    assert public.client_invoice(repeat('0', 32)) is null, 'jeton de facture invalide accepté';
    assert (select count(*) from public.invoices) = 0, 'un visiteur lit la table des factures';

    -- Bob ne peut pas annuler la facture d'Alice
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', bob)::text, true);
    perform public.create_organization('Entreprise de Bob', null, null);
    begin perform public.credit_invoice(f2); raise exception 'Bob annule la facture d''Alice'; exception when insufficient_privilege then null; end;

    -- Client supprimé : factures et avoir restent
    perform set_config('request.jwt.claims', json_build_object('sub', alice)::text, true);
    perform public.delete_customer(c);
    select count(*) into n from public.invoices where organization_id = a;
    assert n = 3, 'factures ou avoir perdus à la suppression du client';

    reset role;
    raise exception using errcode = 'FL000';
  exception when sqlstate 'FL000' then null;
  end;
end
$test$;

select 'OK : avoirs et alertes vérifiés (aucune donnée de test conservée)' as resultat;
