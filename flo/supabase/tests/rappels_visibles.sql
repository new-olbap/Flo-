-- Test : à coller dans Supabase > SQL Editor > Run APRÈS la migration 0027. Tout s'annule à la fin.
-- Résultat attendu : « OK : rappels visibles vérifiés ».
do $test$
declare
  alice constant uuid := '00000000-0000-0000-0000-0000000000ae';
  bob   constant uuid := '00000000-0000-0000-0000-0000000000be';
  a uuid; c uuid; e uuid;
begin
  delete from auth.users where id in (alice, bob);
  begin
    insert into auth.users (id, email) values (alice, 'ae@test.flo'), (bob, 'be@test.flo');
    update public.flo_reglages set code_obligatoire = false, demo_user = null;
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', alice)::text, true);
    a := public.create_organization('Rappels Alice', 'Maintenance', null);
    insert into public.customers (organization_id, last_name) values (a, 'Martin') returning id into c;
    insert into public.equipments (organization_id, customer_id, name, next_due_on) values (a, c, 'Chaudière', current_date + 20) returning id into e;
    reset role;
    insert into public.equipment_notices (equipment_id, due_on) values (e, current_date + 20);
    set local role authenticated;
    assert (select count(*) from public.equipment_notices where equipment_id = e) = 1, 'Alice ne voit pas le rappel de son équipement';
    begin insert into public.equipment_notices (equipment_id, due_on) values (e, current_date); raise exception 'un membre écrit un rappel';
    exception when insufficient_privilege then null; end;
    perform set_config('request.jwt.claims', json_build_object('sub', bob)::text, true);
    perform public.create_organization('Bureau Bob', 'Maintenance', null);
    assert (select count(*) from public.equipment_notices) = 0, 'Bob voit les rappels d''Alice';
    reset role;
    raise exception using errcode = 'FL000';
  exception when sqlstate 'FL000' then null;
  end;
end
$test$;

select 'OK : rappels visibles vérifiés (aucune donnée de test conservée)' as resultat;
