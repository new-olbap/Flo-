-- Test du suivi des relances et du devis lié à l'intervention : à coller dans
-- Supabase > SQL Editor > Run APRÈS la migration 0024. Tout s'annule à la fin. Résultat attendu : « OK : bureau vérifié ».
do $test$
declare
  alice constant uuid := '00000000-0000-0000-0000-0000000000ad';
  bob   constant uuid := '00000000-0000-0000-0000-0000000000bd';
  a uuid; b uuid; c uuid; cb uuid; q uuid; qb uuid; rdv uuid;
begin
  delete from auth.users where id in (alice, bob);
  begin
    insert into auth.users (id, email) values (alice, 'ad@test.flo'), (bob, 'bd@test.flo');
    update public.flo_reglages set code_obligatoire = false, demo_user = null;
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', bob)::text, true);
    b := public.create_organization('Bureau Bob', 'Maintenance', null);
    insert into public.customers (organization_id, last_name) values (b, 'Client de Bob') returning id into cb;
    insert into public.quotes (organization_id, customer_id, title, lines, valid_until)
      values (b, cb, 'Devis de Bob', '[{"label":"x","qty":1,"unit_cents":100}]', current_date + 30) returning id into qb;

    perform set_config('request.jwt.claims', json_build_object('sub', alice)::text, true);
    a := public.create_organization('Bureau Alice', 'Maintenance', null);
    insert into public.customers (organization_id, last_name) values (a, 'Martin') returning id into c;
    insert into public.quotes (organization_id, customer_id, title, lines, valid_until)
      values (a, c, 'Remplacement circulateur', '[{"label":"Circulateur","qty":1,"unit_cents":42000}]', current_date + 30) returning id into q;

    -- Relance notée : par la personne connectée, impossible au nom d'un autre
    insert into public.follow_ups (organization_id, customer_id, kind, ref_id) values (a, c, 'quote', q);
    assert (select done_by from public.follow_ups where ref_id = q) = alice, 'relance : auteur non enregistré';
    begin
      insert into public.follow_ups (organization_id, customer_id, kind, ref_id, done_by) values (a, c, 'quote', q, bob);
      raise exception 'relance notée au nom de quelqu''un d''autre';
    exception when insufficient_privilege then null;
    end;

    -- Intervention liée au devis ; un devis d'une autre entreprise est refusé ; supprimer le devis garde le rendez-vous
    insert into public.appointments (organization_id, customer_id, staff_id, starts_at, ends_at, quote_id)
      values (a, c, alice, now() + interval '1 day', now() + interval '1 day 1 hour', q) returning id into rdv;
    begin
      update public.appointments set quote_id = qb where id = rdv;
      raise exception 'rendez-vous lié au devis d''une autre entreprise';
    exception when foreign_key_violation then null;
    end;
    delete from public.quotes where id = q;
    assert (select quote_id is null from public.appointments where id = rdv), 'devis supprimé : lien gardé';
    assert exists (select 1 from public.appointments where id = rdv), 'devis supprimé : rendez-vous perdu';

    -- Bob ne voit pas les relances d'Alice et ne peut pas en noter chez elle
    perform set_config('request.jwt.claims', json_build_object('sub', bob)::text, true);
    assert (select count(*) from public.follow_ups) = 0, 'Bob lit les relances d''Alice';
    begin
      insert into public.follow_ups (organization_id, customer_id, kind, ref_id) values (a, c, 'prospect', c);
      raise exception 'Bob note une relance chez Alice';
    exception when insufficient_privilege then null;
    end;

    -- Client supprimé (RGPD) : ses relances partent avec lui
    perform set_config('request.jwt.claims', json_build_object('sub', alice)::text, true);
    perform public.delete_customer(c);
    assert (select count(*) from public.follow_ups where organization_id = a) = 0, 'relances gardées après suppression du client';

    reset role;
    raise exception using errcode = 'FL000';
  exception when sqlstate 'FL000' then null;
  end;
end
$test$;

select 'OK : bureau vérifié (aucune donnée de test conservée)' as resultat;
