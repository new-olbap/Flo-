-- Test Homeco Maintenance (équipements, rappels, demandes, catalogue, domiciles, créneaux libres) : à coller dans
-- Supabase > SQL Editor > Run APRÈS la migration 0023. Tout s'annule à la fin. Résultat attendu : « OK : Homeco Maintenance vérifié ».
do $test$
declare
  alice constant uuid := '00000000-0000-0000-0000-0000000000ac';
  bob   constant uuid := '00000000-0000-0000-0000-0000000000bc';
  s     constant text := repeat('ef', 32);
  a uuid; c uuid; e1 uuid; e2 uuid; e3 uuid; rdv uuid; sl text; r uuid; n int; d date := current_date + 1;
begin
  delete from auth.users where id in (alice, bob);
  begin
    insert into auth.users (id, email) values (alice, 'ac@test.flo'), (bob, 'bc@test.flo');
    update public.flo_reglages set code_obligatoire = false, cron_secret = s, demo_user = null;
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', alice)::text, true);
    a := public.create_organization('Homeco Test', 'Maintenance', '1 place de la Bourse, 33000 Bordeaux');
    update public.organizations set sms_reminders = true, booking_enabled = true where id = a returning organizations.slug into sl;
    insert into public.customers (organization_id, last_name, phone, address) values (a, 'Durand', '0612345678', '4 allée des Pins, 33600 Pessac') returning id into c;

    -- Équipements : échéance dans 20 jours (rappel), dans 40 jours (trop tôt), déjà passée (pas de rappel)
    insert into public.equipments (organization_id, customer_id, name, site, next_due_on) values (a, c, 'PAC air-eau', '2 rue du Lac, 33000 Bordeaux', current_date + 20) returning id into e1;
    insert into public.equipments (organization_id, customer_id, name, next_due_on) values (a, c, 'Chaudière gaz', current_date + 40) returning id into e2;
    insert into public.equipments (organization_id, customer_id, name, next_due_on) values (a, c, 'Clim', current_date - 3) returning id into e3;

    set local role anon;
    perform set_config('request.jwt.claims', '', true);
    begin perform * from public.equipment_reminders_due(repeat('00', 32)); raise exception 'rappels lus sans le secret';
    exception when insufficient_privilege then null; end;
    assert (select array_agg(equipment_id) from public.equipment_reminders_due(s)) = array[e1], 'rappels : mauvaise sélection';
    assert (select site from public.equipment_reminders_due(s)) = '2 rue du Lac, 33000 Bordeaux', 'rappel : adresse du site perdue';
    perform public.equipment_reminders_sent(s, json_build_array(json_build_object('equipment_id', e1, 'due_on', current_date + 20)));
    assert (select count(*) from public.equipment_reminders_due(s)) = 0, 'rappel envoyé deux fois';
    assert (select count(*) from public.equipments) = 0, 'un visiteur lit les équipements';

    -- Échéance déplacée → nouveau rappel ; rendez-vous déjà prévu sur l'équipement → pas de rappel
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', alice)::text, true);
    update public.equipments set next_due_on = current_date + 25 where id = e1;
    set local role anon;
    perform set_config('request.jwt.claims', '', true);
    assert (select count(*) from public.equipment_reminders_due(s)) = 1, 'échéance déplacée sans nouveau rappel';
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', alice)::text, true);
    rdv := public.save_appointment(null, c, null, alice, current_date + 10, '09:00', 60, null);
    update public.appointments set equipment_id = e1 where id = rdv;
    set local role anon;
    perform set_config('request.jwt.claims', '', true);
    assert (select count(*) from public.equipment_reminders_due(s)) = 0, 'rappel malgré un rendez-vous prévu';

    -- Formulaire public : une demande (entretien ou SAV), jamais un rendez-vous
    r := public.public_request(sl, 'sav', 'Paul', 'Martin', '06 11 22 33 44', null, '8 cours de l''Intendance, Bordeaux', 'Unité intérieure Daikin', 'Fuite d''eau sous l''unité');
    begin perform public.public_request(sl, 'installation', null, 'X', '0611223344', null, null, null, 'Pose'); raise exception 'installation demandée en ligne';
    exception when sqlstate '22023' then null; end;
    begin perform public.public_request(sl, 'entretien', null, 'X', '0611223344', null, null, null, ''); raise exception 'demande sans motif';
    exception when sqlstate '22023' then null; end;

    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', alice)::text, true);
    assert (select kind = 'sav' and appointment_id is null and equipment = 'Unité intérieure Daikin' and site like '8 cours%' from public.requests where id = r), 'demande mal enregistrée';
    assert (select count(*) from public.appointments where organization_id = a) = 1, 'la demande a créé un rendez-vous';

    -- Équipement supprimé : le rendez-vous reste, sans équipement
    delete from public.equipments where id = e1;
    assert (select equipment_id is null and organization_id = a from public.appointments where id = rdv), 'rendez-vous abîmé par la suppression de l''équipement';

    -- Catalogue : import tout ou rien, recherche sans accents, jamais visible d'une autre entreprise
    n := public.catalog_replace('[{"reference":"DAI-FTXM25","designation":"Unité intérieure murale 2,5 kW","brand":"Daikin","unit_cents":89000,"cost_cents":61000},
                                  {"reference":"DAI-RXM25","designation":"Unité extérieure 2,5 kW","brand":"Daikin","unit_cents":120000,"cost_cents":84000},
                                  {"reference":null,"designation":"Liaison frigorifique 1/4 - 3/8","brand":null,"unit_cents":2500,"cost_cents":900}]');
    assert n = 3, 'catalogue : import incomplet';
    assert (select array_agg(reference) from public.search_articles('unite')) = array['DAI-FTXM25', 'DAI-RXM25'] or
           (select count(*) from public.search_articles('unite')) = 2, 'recherche « unite » sans les unités';
    assert (select reference from public.search_articles('UNITÉ int')) = 'DAI-FTXM25', 'recherche à plusieurs mots ou accents';
    assert (select count(*) from public.search_articles('%')) = 0, 'recherche trop courte acceptée';
    assert public.catalog_replace('[{"reference":"X","designation":"Nouveau","brand":null,"unit_cents":100,"cost_cents":null}]') = 1, 'catalogue non remplacé';
    assert (select count(*) from public.articles where organization_id = a) = 1, 'ancien catalogue resté';

    -- Domicile et créneaux libres
    insert into public.staff_homes (organization_id, user_id, address) values (a, alice, '10 rue Sainte-Catherine, 33000 Bordeaux');
    perform public.set_weekly_hours(alice, jsonb_build_array(
      jsonb_build_object('weekday', extract(isodow from d), 'start_time', '08:00', 'end_time', '12:00')));
    perform public.save_appointment(null, c, null, alice, d, '09:00', 60, null);
    assert (select array_agg(slot_time order by slot_time) from public.free_slots(d, 1, 60) where user_id = alice) = array['08:00', '10:00', '10:30', '11:00'],
      'créneaux libres faux : ' || (select string_agg(slot_time, ',') from public.free_slots(d, 1, 60));
    begin perform * from public.free_slots(d, 1, 5); raise exception 'durée de 5 min acceptée'; exception when sqlstate '22023' then null; end;

    -- Bob (autre entreprise) ne voit rien d'Alice
    perform set_config('request.jwt.claims', json_build_object('sub', bob)::text, true);
    perform public.create_organization('Entreprise de Bob', null, null);
    assert (select count(*) from public.equipments) = 0, 'Bob voit les équipements d''Alice';
    assert (select count(*) from public.articles) = 0 and (select count(*) from public.search_articles('nouveau')) = 0, 'Bob voit le catalogue d''Alice';
    assert (select count(*) from public.staff_homes) = 0, 'Bob voit le domicile d''Alice';
    assert (select count(*) from public.free_slots(d, 1, 60) where user_id = alice) = 0, 'Bob voit les créneaux d''Alice';
    begin
      insert into public.equipments (organization_id, customer_id, name) values (a, c, 'Intrus');
      raise exception 'Bob ajoute un équipement chez Alice';
    exception when insufficient_privilege then null;
    end;

    -- Client supprimé (RGPD) : ses équipements partent avec lui
    perform set_config('request.jwt.claims', json_build_object('sub', alice)::text, true);
    perform public.delete_customer(c);
    assert (select count(*) from public.equipments where organization_id = a) = 0, 'équipements gardés après suppression du client';

    reset role;
    raise exception using errcode = 'FL000';
  exception when sqlstate 'FL000' then null;
  end;
end
$test$;

select 'OK : Homeco Maintenance vérifié (aucune donnée de test conservée)' as resultat;
