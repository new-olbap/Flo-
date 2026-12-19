import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import Card from "@/components/Card";
import { Field, Notice, Select, TextArea, primaryBtn } from "@/components/ui";
import { addDays, todayIn } from "@/lib/dates";
import { isUuid } from "@/lib/form";
import { createClient, getSession } from "@/lib/supabase/server";
import { formOptions } from "../../agenda/options";
import { createQuote } from "../actions";
import { NB_LIGNES } from "@/lib/devis";
import LignesDevis from "./LignesDevis";

export default async function NouveauDevis({ searchParams }: { searchParams: Promise<{ client?: string; erreur?: string }> }) {
  const sp = await searchParams;
  const session = (await getSession())!;
  const { customers } = await formOptions(await createClient());
  const client = sp.client && isUuid(sp.client) ? sp.client : "";

  return (
    <main className="space-y-5">
      <Link href="/devis" className="inline-flex items-center gap-1 text-sm font-medium hover:underline"><ArrowLeft size={16} aria-hidden /> Tous les devis</Link>
      <Card className="space-y-5">
        <h1 className="text-2xl font-bold">Nouveau devis</h1>
        <Notice erreur={sp.erreur} />
        {customers.length === 0 ? (
          <p className="text-muted">Ajoutez d’abord un client dans <Link href="/clients" className="underline">Clients</Link>.</p>
        ) : (
          <form action={createQuote} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Select label="Client" name="client" required defaultValue={client} options={[["", "Choisir…"], ...customers]} />
              <Field label="Objet du devis" name="title" required minLength={2} maxLength={200} placeholder="Ex. Remplacement du chauffe-eau" />
            </div>
            <LignesDevis n={NB_LIGNES} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Select label="TVA" name="tva" defaultValue="0" options={[
                ["0", "Pas de TVA (micro-entreprise, art. 293 B du CGI)"], ["5.5", "5,5 %"], ["10", "10 % (travaux dans un logement de plus de 2 ans)"], ["20", "20 %"],
              ]} />
              <Field label="Valable jusqu’au" name="valid_until" type="date" required defaultValue={addDays(todayIn(session.organization!.timezone), 30)} />
            </div>
            <TextArea label="Conditions et remarques (facultatif)" name="notes" maxLength={2000} placeholder="Ex. Acompte de 30 % à la signature. Délai d’intervention : 2 semaines." />
            <button className={primaryBtn}>Créer le devis</button>
          </form>
        )}
      </Card>
    </main>
  );
}
