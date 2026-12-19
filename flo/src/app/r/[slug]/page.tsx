import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Field, Notice, TextArea, buttonCls } from "@/components/ui";
import Logo from "@/components/Logo";
import { createClient } from "@/lib/supabase/server";
import { publicRequest } from "./actions";

type Info = { name: string; trade: string | null };

async function getInfo(slug: string) {
  const { data } = await (await createClient()).rpc("public_booking", { p_slug: slug });
  return data as Info | null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const info = await getInfo((await params).slug);
  return { title: info ? `Demande d’intervention — ${info.name}` : "Formulaire introuvable", robots: { index: false } };
}

const TYPES = [
  ["entretien", "Entretien", "Visite d’entretien d’un équipement (chaudière, pompe à chaleur, climatisation…)"],
  ["sav", "SAV / dépannage", "Une panne, une fuite, un bruit, un code erreur…"],
] as const;

// Formulaire public : entretien ou SAV seulement (une installation se prépare par téléphone). Pas de créneau : l'entreprise rappelle.
export default async function Demande({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ type?: string; erreur?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const info = await getInfo(slug);
  if (!info) notFound();
  const kind = TYPES.some(([k]) => k === sp.type) ? sp.type : "entretien";

  return (
    <main className="mx-auto max-w-2xl space-y-6 px-4 py-10">
      <header className="space-y-3">
        <Logo size={34} />
        <h1 className="text-3xl font-bold tracking-tight">{info.name}</h1>
        <p className="text-muted">Demande d’entretien ou de dépannage. Nous vous rappelons pour convenir du rendez-vous. <strong className="text-ink">Pour une installation, appelez-nous directement.</strong></p>
      </header>
      <div className="glass space-y-5 p-6">
        <Notice erreur={sp.erreur} />
        <form action={publicRequest} className="space-y-5">
          {[["slug", slug], ["ts", String(Date.now())]].map(([n, v]) => <input key={n} type="hidden" name={n} value={v} />)}
          <div aria-hidden className="absolute -left-[9999px]"><label>Site web <input name="website" tabIndex={-1} autoComplete="off" /></label></div>
          <fieldset className="grid gap-2 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-medium">Votre demande concerne</legend>
            {TYPES.map(([k, label, sub]) => (
              <label key={k} className="flex cursor-pointer gap-3 rounded-lg border border-line bg-white p-3 has-[:checked]:border-brand has-[:checked]:bg-brand/5">
                <input type="radio" name="kind" value={k} defaultChecked={k === kind} required className="mt-1 h-4 w-4 accent-[var(--brand)]" />
                <span><span className="block font-semibold">{label}</span><span className="block text-xs text-muted">{sub}</span></span>
              </label>
            ))}
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Prénom" name="first_name" autoComplete="given-name" maxLength={80} />
            <Field label="Nom" name="last_name" autoComplete="family-name" maxLength={80} required />
            <Field label="Téléphone" name="phone" type="tel" autoComplete="tel" maxLength={30} required pattern="[0-9+\(\)\.\s\-]{6,30}" title="Chiffres, espaces, +, -, ( ) uniquement" />
            <Field label="E-mail (facultatif)" name="email" type="email" autoComplete="email" maxLength={254} />
            <div className="sm:col-span-2"><Field label="Adresse de l’intervention" name="address" autoComplete="street-address" maxLength={300} required /></div>
            <div className="sm:col-span-2"><Field label="Équipement concerné (si vous le savez)" name="equipment" maxLength={200} placeholder="Ex. Pompe à chaleur Daikin, chaudière Saunier Duval…" /></div>
            <div className="sm:col-span-2"><TextArea label="Motif" name="message" required minLength={3} maxLength={2000} placeholder="Décrivez le besoin ou le problème : code erreur, bruit, fuite, date du dernier entretien…" /></div>
          </div>
          <label className="flex items-start gap-2 text-sm text-muted">
            <input type="checkbox" name="consent" required className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--brand)]" />
            <span>J’accepte que mes coordonnées soient utilisées par {info.name} pour traiter ma demande (<Link href="/confidentialite" target="_blank" className="underline">confidentialité</Link>).</span>
          </label>
          <button className={buttonCls}>Envoyer ma demande</button>
          <p className="text-xs text-muted">Ce n’est pas encore un rendez-vous : {info.name} vous recontacte pour le fixer.</p>
        </form>
      </div>
      <footer className="border-t border-line pt-6 text-xs text-muted">
        <strong className="text-ink">Homeco Maintenance</strong> · <Link href="/mentions-legales" className="underline">Mentions légales</Link> · <Link href="/confidentialite" className="underline">Confidentialité</Link>
      </footer>
    </main>
  );
}
