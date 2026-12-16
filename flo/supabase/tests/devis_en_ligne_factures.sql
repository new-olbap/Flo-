-- Test des devis signés en ligne et des factures : à coller dans Supabase > SQL Editor > Run APRÈS la migration 0021.
-- Tout le test s'annule à la fin. Résultat attendu : « OK : devis en ligne et factures vérifiés ».
do $test$
declare
  alice constant uuid := '00000000-0000-0000-0000-0000000000a8';
  bob   constant uuid := '00000000-0000-0000-0000-0000000000b8';
  sig   constant text := 'data:image/png;base64,iVBORw0KGgo=';
  l     constant jsonb := '[{"label":"Chaudière","qty":1,"unit_cents":250000}]';
  a uuid; b uuid; c uuid; q1 uuid; q2 uuid; q3 uuid; tok text; tok2 text; tok3 text; f1 uuid; f2 uuid; n int;
begin
  delete from auth.users where id in (alice, bob);
  begin
    insert into auth.users (id, email) values (alice, 'a8@test.flo'), (bob, 'b8@test.flo');
    update public.flo_reglages set code_obligatoire = false, demo_user = null;
    set local role authenticated;

    perform set_config('request.jwt.claims', json_build_object('sub', alice)::text, true);
    a := public.create_organization('Chauffage Alice', null, '1 rue A, Bordeaux');
    update public.organizations set siret = '12345678901234', insurance = 'Décennale MAAF n° 123, France' where id = a;
    insert into public.customers (organization_id, last_name, address) values (a, 'Durand', '2 rue B') returning id into c;
    insert into public.quotes (organization_id, customer_id, title, lines, valid_until) values (a, c, 'Chaudière', l, current_date + 30) returning id, client_token into q1, tok;
    insert into public.quotes (organization_id, customer_id, title, lines, valid_until) values (a, c, 'Vieux devis', l, current_date - 1) returning id, client_token into q2, tok2;
    insert into public.quotes (organization_id, customer_id, title, lines, valid_until) values (a, c, 'Autre', l, current_date + 30) returning id, client_token into q3, tok3;
    assert tok ~ '^[0-9a-f]{32}$', 'jeton de devis absent';

    -- Le client (non connecté) lit et signe son devis avec le lien
    set local role anon;
    perform set_config('request.jwt.claims', '', true);
    assert (public.client_quote(tok) ->> 'title') = 'Chaudière', 'le client ne lit pas son devis';
    assert (public.client_quote(tok) ->> 'can_sign')::boolean, 'devis non signable';
    assert public.client_quote('0000000000000000000000000000000') is null, 'jeton invalide accepté';
    assert not public.client_sign_quote(tok, 'M. Durand', 'pas une image'), 'signature invalide acceptée';
    assert public.client_sign_quote(tok, 'M. Durand', sig), 'signature en ligne refusée';
    assert not public.client_sign_quote(tok, 'Quelqu''un', sig), 'devis signé deux fois';
    assert not public.client_sign_quote(tok2, 'M. Durand', sig), 'devis expiré signé en ligne';
    assert (select count(*) from public.quotes) = 0, 'un visiteur lit la table des devis';
    reset role;
    update public.flo_reglages set demo_user = alice; -- Alice devient le compte de démo : pas de signature en ligne
    set local role anon;
    assert not public.client_sign_quote(tok3, 'Visiteur', sig), 'devis de la démo signé en ligne';
    reset role;
    update public.flo_reglages set demo_user = null;
    assert (select status = 'accepted' and signed_at is not null and signer_name = 'M. Durand' from public.quotes where id = q1), 'signature en ligne non enregistrée';
    assert (select status = 'pending' from public.quotes where id = q2), 'devis expiré signé en ligne';
    set local role authenticated;

    -- Factures : seulement depuis un devis accepté, numéros 1, 2 ; figées sauf la date de paiement
    perform set_config('request.jwt.claims', json_build_object('sub', alice)::text, true);
    begin
      perform public.invoice_from_quote(q3, null, null);
      raise exception 'facture d''un devis non accepté';
    exception when sqlstate 'FL010' then null;
    end;
    f1 := public.invoice_from_quote(q1, current_date - 2, current_date + 30);
    update public.quotes set status = 'accepted' where id = q3;
    f2 := public.invoice_from_quote(q3, null, null);
    assert (select array_agg(number order by number) from public.invoices where organization_id = a) = array[1, 2], 'numérotation des factures incorrecte';
    assert (select seller ->> 'insurance' = 'Décennale MAAF n° 123, France' and buyer ->> 'name' = 'Durand' from public.invoices where id = f1), 'mentions non recopiées';
    begin
      update public.invoices set lines = '[]' where id = f1;
      raise exception 'facture modifiable';
    exception when insufficient_privilege then null;
    end;
    update public.invoices set paid_on = current_date where id = f1;
    assert (select paid_on = current_date from public.invoices where id = f1), 'paiement non noté';
    delete from public.invoices where id = f1;
    assert (select count(*) from public.invoices where organization_id = a) = 2, 'facture supprimable';
    begin
      insert into public.invoices (organization_id, number, seller, buyer, title, lines, tva_pct, issued_on, service_date, due_on)
        values (a, 99, '{}', '{}', 'x', l, 0, current_date, current_date, current_date);
      raise exception 'facture insérée sans passer par un devis';
    exception when insufficient_privilege then null;
    end;

    -- Bob ne voit ni ne facture rien chez Alice
    perform set_config('request.jwt.claims', json_build_object('sub', bob)::text, true);
    b := public.create_organization('Entreprise de Bob', null, null);
    assert (select count(*) from public.invoices) = 0, 'Bob voit les factures d''Alice';
    begin
      perform public.invoice_from_quote(q1, null, null);
      raise exception 'Bob facture le devis d''Alice';
    exception when insufficient_privilege then null;
    end;

    -- Client supprimé (RGPD) : les factures restent (obligation comptable), avec le client recopié
    perform set_config('request.jwt.claims', json_build_object('sub', alice)::text, true);
    perform public.delete_customer(c);
    select count(*) into n from public.invoices where organization_id = a and customer_id is null and buyer ->> 'name' = 'Durand';
    assert n = 2, 'factures perdues à la suppression du client';

    reset role;
    raise exception using errcode = 'FL000';
  exception when sqlstate 'FL000' then null;
  end;
end
$test$;

select 'OK : devis en ligne et factures vérifiés (aucune donnée de test conservée)' as resultat;
