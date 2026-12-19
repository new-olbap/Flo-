-- HOMECO — Le bureau voit le rappel automatique déjà envoyé au client pour une échéance d'entretien.
-- À coller dans Supabase > SQL Editor > Run (une seule fois, après 0026). Sans elle, la mention ne s'affiche pas, rien d'autre ne change.

grant select on public.equipment_notices to authenticated;
create policy "les membres lisent les rappels envoyés" on public.equipment_notices
  for select to authenticated using (exists (select 1 from public.equipments e where e.id = equipment_id and public.is_member(e.organization_id)));
