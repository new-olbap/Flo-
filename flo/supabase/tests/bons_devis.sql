-- Test des bons d'intervention et des devis : à coller dans Supabase > SQL Editor > Run APRÈS la migration 0020.
-- Tout le test s'annule à la fin. Résultat attendu : « OK : bons et devis vérifiés ».
do $test$
declare
  alice constant uuid := '00000000-0000-0000-0000-0000000000a7';
  bob   constant uuid := '00000000-0000-0000-0000-0000000000b7';
  sig   constant text := 'data:image/png;base64,iVBORw0KGgo=';
  a uuid; b uuid; c uuid; c_b uuid; rdv uuid; q1 uuid; q2 uuid;
begin
  delete from auth.users where id in (alice, bob);
  begin
    insert into auth.users (id, email) values (alice, 'a7@test.flo'), (bob, 'b7@test.flo');
    update public.flo_reglages set code_obligatoire = false;
    set local role authenticated;

    perform set_config('request.jwt.claims', json_build_object('sub', bob)::text, true);
    b := public.create_organization('Entreprise de Bob', null, null);
    insert into public.customers (organization_id, last_name) values (b, 'Client de Bob') returning id into c_b;
    insert into public.quotes (organization_id, customer_id, title, lines, valid_until)
      values (b, c_b, 'Devis Bob', '[{"label":"x","qty":1,"unit_cents":100}]', current_date + 30);

    perform set_config('request.jwt.claims', json_build_object('sub', alice)::text, true);
    a := public.create_organization('Chauffage Alice', null, null);
    update public.organizations set siret = '12345678901234' where id = a;
    insert into public.customers (organization_id, last_name) values (a, 'Durand') returning id into c;
    insert into public.appointments (organization_id, customer_id, staff_id, starts_at, ends_at)
      values (a, c, alice, now(), now() + interval '1 hour') returning id into rdv;

    -- Bon : date de signature posée par la base ; une fois créé, il ne se modifie plus.
    insert into public.interventions (appointment_id, organization_id, report, signer_name, signature, signed_at)
      values (rdv, a, 'Chaudière nettoyée', 'M. Durand', sig, '2000-01-01');
    assert (select signed_at > now() - interval '1 minute' from public.interventions where appointment_id = rdv), 'date de signature falsifiable';
    update public.interventions set report = 'modifié' where appointment_id = rdv;
    assert (select report from public.interventions where appointment_id = rdv) = 'Chaudière nettoyée', 'bon signé modifiable';
    begin
      insert into public.interventions (appointment_id, organization_id, report, signer_name, signature) values (rdv, b, 'x', 'x', sig);
      raise exception 'bon rattaché à une autre entreprise';
    exception when others then if sqlerrm like 'bon rattaché%' then raise; end if;
    end;

    -- Devis : numérotés 1, 2 par entreprise ; un devis signé ne se modifie plus.
    insert into public.quotes (organization_id, customer_id, title, lines, valid_until)
      values (a, c, 'Remplacement chaudière', '[{"label":"Chaudière","qty":1,"unit_cents":250000}]', current_date + 30) returning id into q1;
    insert into public.quotes (organization_id, customer_id, title, lines, valid_until, number)
      values (a, c, 'Entretien', '[{"label":"Entretien","qty":1,"unit_cents":12000}]', current_date + 30, 99) returning id into q2;
    assert (select array_agg(number order by number) from public.quotes where organization_id = a) = array[1, 2], 'numérotation incorrecte';
    update public.quotes set status = 'accepted', signer_name = 'M. Durand', signature = sig where id = q1;
    assert (select signed_at is not null from public.quotes where id = q1), 'signature du devis non horodatée';
    update public.quotes set title = 'modifié' where id = q1;
    assert (select title from public.quotes where id = q1) = 'Remplacement chaudière', 'devis signé modifiable';
    begin
      update public.quotes set signature = sig where id = q2; -- signé sans être accepté
      raise exception 'signature sans acceptation';
    exception when check_violation then null;
    end;
    assert (select count(*) from public.quotes) = 2, 'Alice voit les devis de Bob';

    -- Bob ne voit rien d'Alice
    perform set_config('request.jwt.claims', json_build_object('sub', bob)::text, true);
    assert (select count(*) from public.interventions) = 0, 'Bob voit les bons d''Alice';
    assert (select count(*) from public.quotes) = 1, 'Bob voit les devis d''Alice';

    -- Suppression du client (RGPD) : bons et devis partent avec lui
    perform set_config('request.jwt.claims', json_build_object('sub', alice)::text, true);
    perform public.delete_customer(c);
    assert (select count(*) from public.interventions) = 0, 'bon conservé après suppression du client';
    assert (select count(*) from public.quotes) = 0, 'devis conservé après suppression du client';

    reset role;
    raise exception using errcode = 'FL000';
  exception when sqlstate 'FL000' then null;
  end;
end
$test$;

select 'OK : bons et devis vérifiés (aucune donnée de test conservée)' as resultat;
