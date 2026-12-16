import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import Card from "@/components/Card";
import { Field, Notice, Select, TextArea, inputCls, primaryBtn } from "@/components/ui";
import { addDays, todayIn } from "@/lib/dates";
import { NB_LIGNES } from "@/lib/devis";
import { isUuid } from "@/lib/form";
import { createClient, getSession } from "@/lib/supabase/server";
import { formOptions } from "../../agenda/options";
import { createQuote } from "../actions";

const PRIX = "[0-9 ]{1,9}([.,][0-9]{1,2})?";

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
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Lignes (laissez vides celles qui ne servent pas) — prix hors taxes</legend>
              <div className="hidden grid-cols-[1fr_6rem_8rem] gap-2 text-xs text-muted sm:grid"><span>Désignation</span><span>Quantité</span><span>Prix unitaire (€)</span></div>
              {Array.from({ length: NB_LIGNES }, (_, i) => (
                <div key={i} className="grid grid-cols-[1fr_5rem_7rem] gap-2 sm:grid-cols-[1fr_6rem_8rem]">
                  <input name={`label_${i}`} aria-label={`Ligne ${i + 1} : désignation`} maxLength={300} required={i === 0} className={inputCls} placeholder={i === 0 ? "Ex. Chauffe-eau 200 L" : ""} />
                  <input name={`qty_${i}`} aria-label={`Ligne ${i + 1} : quantité`} inputMode="decimal" pattern="[0-9]{1,6}([.,][0-9]{1,2})?" placeholder="1" className={inputCls} />
                  <input name={`price_${i}`} aria-label={`Ligne ${i + 1} : prix unitaire en euros`} inputMode="decimal" pattern={PRIX} required={i === 0} className={inputCls} placeholder="0" />
                </div>
              ))}
            </fieldset>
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
