import { isUuid } from "@/lib/form";
import { createClient } from "@/lib/supabase/server";

// Toutes les données d'un client (droit d'accès / portabilité RGPD), en JSON lisible.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return new Response("Introuvable", { status: 404 });
  const sb = await createClient();
  const { data: client } = await sb.from("customers").select("first_name, last_name, phone, email, address, notes, kind, archived_at, created_at").eq("id", id).maybeSingle();
  if (!client) return new Response("Introuvable", { status: 404 });
  const [{ data: rdv }, { data: demandes }, { data: devis }, { data: factures }, { data: equipements }] = await Promise.all([
    sb.rpc("agenda", { p_customer: id }),
    sb.from("requests").select("source, kind, status, site, equipment, message, created_at").eq("customer_id", id),
    sb.from("quotes").select("number, title, lines, tva_pct, status, valid_until, notes, signer_name, signed_at, created_at").eq("customer_id", id),
    sb.from("invoices").select("number, title, lines, tva_pct, buyer, issued_on, service_date, due_on, paid_on").eq("customer_id", id),
    sb.from("equipments").select("name, model, serial, site, installed_on, last_service_on, interval_months, next_due_on, notes, archived_at").eq("customer_id", id),
  ]);
  const ids = ((rdv ?? []) as { id: string }[]).map((a) => a.id);
  const { data: bons } = ids.length ? await sb.from("interventions").select("appointment_id, report, signer_name, signed_at").in("appointment_id", ids) : { data: [] };
  const rendez_vous = ((rdv ?? []) as Record<string, unknown>[]).map((a) => ({ date: a.day, debut: a.start_time, fin: a.end_time, statut: a.status, prestation: a.service_name, avec: a.staff_name, notes: a.notes }));
  return new Response(JSON.stringify({ exporte_le: new Date().toISOString(), client, rendez_vous, demandes: demandes ?? [], devis: devis ?? [], factures: factures ?? [], equipements: equipements ?? [], bons_d_intervention: bons ?? [] }, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="client-${id.slice(0, 8)}.json"` },
  });
}
