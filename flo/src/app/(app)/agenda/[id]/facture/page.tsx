import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import Card from "@/components/Card";
import { Field, Notice, Select, primaryBtn } from "@/components/ui";
import { fmt } from "@/lib/dates";
import { NB_LIGNES, TVA_OPTIONS, tvaHabituelle } from "@/lib/devis";
import { isUuid } from "@/lib/form";
import { createClient } from "@/lib/supabase/server";
import LignesDevis from "../../../devis/nouveau/LignesDevis";
import { createSavInvoice } from "../../actions";
import type { AgendaRow } from "../../types";

export const metadata = { title: "Facturer l’intervention — Homeco Maintenance" };

// Facture d'une intervention sans devis (SAV, dépannage). Avec un devis, on facture le devis.
export default async function FactureIntervention({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ erreur?: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const sb = await createClient();
  const { data } = await sb.rpc("agenda", { p_id: id });
  const a = (data as AgendaRow[] | null)?.[0];
  if (!a || !a.customer_id) notFound();
  const [{ data: lien }, { data: bon }, { data: facture }, tva] = await Promise.all([
    sb.from("appointments").select("quote_id, equipment:equipments(name)").eq("id", id).maybeSingle(),
    sb.from("interventions").select("report").eq("appointment_id", id).maybeSingle(),
    sb.from("invoices").select("id").eq("appointment_id", id).maybeSingle(),
    tvaHabituelle(sb),
  ]);
  if (facture) redirect(`/factures/${facture.id}`);
  if (lien?.quote_id) redirect(`/devis/${lien.quote_id}#facture`);
  const eq = (lien?.equipment as unknown as { name: string } | null)?.name;
  const jour = fmt(a.day, { day: "numeric", month: "long", year: "numeric" });

  return (
    <main className="space-y-5">
      <Link href={`/agenda/${id}`} className="inline-flex items-center gap-1 text-sm font-medium hover:underline"><ArrowLeft size={16} aria-hidden /> Retour à l’intervention</Link>
      <Card className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold">Facturer l’intervention</h1>
          <p className="text-sm text-muted">{a.customer_name} · {jour} · {a.staff_name}</p>
        </div>
        {bon?.report && <p className="bg-surface p-3 text-sm"><span className="font-semibold">Travaux notés sur le bon : </span>{bon.report}</p>}
        <Notice erreur={(await searchParams).erreur} />
        <form action={createSavInvoice} className="space-y-5">
          <input type="hidden" name="id" value={id} />
          <Field label="Objet" name="title" required minLength={2} maxLength={200} defaultValue={[a.service_name ?? "Intervention", eq].filter(Boolean).join(" · ") + ` du ${jour}`} />
          <LignesDevis n={NB_LIGNES} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Select label="TVA" name="tva" defaultValue={tva} options={TVA_OPTIONS} />
            <Select label="Paiement" name="delai" defaultValue="0" options={[["0", "À réception"], ["15", "Sous 15 jours"], ["30", "Sous 30 jours"], ["45", "Sous 45 jours"]]} />
          </div>
          <p className="text-xs text-muted">Une facture émise ne se modifie plus et ne se supprime pas (une erreur se corrige par un avoir).</p>
          <button className={primaryBtn}>Émettre la facture</button>
        </form>
      </Card>
    </main>
  );
}
