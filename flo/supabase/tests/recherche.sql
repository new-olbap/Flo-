-- Test de la recherche sans accents : à coller dans Supabase > SQL Editor > Run APRÈS la migration 0026.
-- Tout s'annule à la fin. Résultat attendu : « OK : recherche sans accents vérifiée ».
do $test$
declare
  alice constant uuid := '00000000-0000-0000-0000-0000000000ae';
  a uuid; c uuid; e uuid; rdv uuid;
begin
  delete from auth.users where id = alice;
  begin
    insert into auth.users (id, email) values (alice, 'ae@test.flo');
    update public.flo_reglages set code_obligatoire = false, demo_user = null;
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', alice)::text, true);
    a := public.create_organization('Recherche Alice', 'Maintenance', null);
    assert public.plain('Hélène BŒUF à Lège-Cap-Ferret') = 'helene boeuf a lege-cap-ferret', 'plain() : ' || public.plain('Hélène BŒUF à Lège-Cap-Ferret');

    insert into public.customers (organization_id, first_name, last_name, phone, address)
      values (a, 'Hélène', 'Bœuf', '05 56 11 22 03', '27 rue Judaïque, Bordeaux') returning id into c;
    assert (select count(*) from public.customers where search_key ilike '%helene boeuf%' and search_key ilike '%judaique%' and search_key ilike '%0556112203%') = 1,
      'client introuvable sans accents';
    update public.customers set address = 'Mérignac' where id = c;
    assert (select search_key like '%merignac%' and search_key not like '%judaique%' from public.customers where id = c), 'texte de recherche pas mis à jour';

    insert into public.equipments (organization_id, customer_id, name, model, serial) values (a, c, 'Chaudière gaz', 'De Dietrich', 'DD-30017') returning id into e;
    assert (select search_key from public.equipments where id = e) = 'chaudiere gaz de dietrich dd-30017 ', 'équipement mal indexé';

    insert into public.appointments (organization_id, customer_id, staff_id, starts_at, ends_at)
      values (a, c, alice, now() - interval '1 day', now() - interval '23 hours') returning id into rdv;
    insert into public.interventions (appointment_id, organization_id, report, signer_name, signature)
      values (rdv, a, 'Thermocouple changé, ÉLECTRODES nettoyées', 'Hélène', 'data:image/png;base64,AAAA');
    assert (select count(*) from public.interventions where search_key ilike '%electrodes nettoyees%') = 1, 'bon introuvable sans accents';

    reset role;
    raise exception using errcode = 'FL000';
  exception when sqlstate 'FL000' then null;
  end;
end
$test$;

select 'OK : recherche sans accents vérifiée (aucune donnée de test conservée)' as resultat;
