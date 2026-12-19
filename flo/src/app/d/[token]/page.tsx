import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import DevisDocument, { jour, type Client } from "@/components/DevisDocument";
import type { Org } from "@/components/Document";
import PrintButton from "@/components/PrintButton";
import SignaturePad from "@/components/SignaturePad";
import { Field, Notice, buttonCls } from "@/components/ui";
import type { Devis } from "@/lib/devis";
import { createClient } from "@/lib/supabase/server";
import { signOnline } from "./actions";

export const metadata: Metadata = { title: "Mon devis", robots: { index: false } };

type Q = Devis & { org: Org & { phone: string | null; timezone: string }; client: Client; can_sign: boolean };

// Page du client (lien secret reçu par e-mail, SMS ou WhatsApp) : son devis, et de quoi le signer « Bon pour accord ».
export default async function MonDevis({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ erreur?: string; info?: string }> }) {
  const { token } = await params;
  if (!/^[0-9a-f]{32}$/.test(token)) notFound();
  const sb = await createClient();
  const { data } = await sb.rpc("client_quote", { p_token: token });
  if (!data) notFound();
  const q = data as Q;
  const nom = [q.client.first_name, q.client.last_name].filter(Boolean).join(" ");

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <p className="text-sm text-muted">Devis de <strong className="text-ink">{q.org.name}</strong></p>
        <PrintButton />
      </div>
      <div className="print:hidden"><Notice {...await searchParams} /></div>
      <DevisDocument d={q} org={q.org} client={q.client} tz={q.org.timezone} titre={`Devis n° ${q.number}`}
        dates={`Du ${jour(q.created_at)} · valable jusqu’au ${jour(q.valid_until)}`} />

      {q.can_sign ? (
        <section className="space-y-4 border border-line p-5 print:hidden">
          <h2 className="text-lg font-semibold">Signer le devis</h2>
          <form action={signOnline} className="space-y-4">
            <input type="hidden" name="token" value={token} />
            <Field label="Votre nom" name="signer" defaultValue={nom} maxLength={120} required autoComplete="name" />
            <SignaturePad name="signature" />
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="accord" required className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--ink)]" />
              Bon pour accord : j’accepte ce devis et ses conditions.
            </label>
            <button className={buttonCls}>Signer et accepter le devis</button>
          </form>
        </section>
      ) : !q.signature && (
        <p className="text-sm text-muted print:hidden">
          {q.status === "refused" ? "Ce devis a été refusé." : "Ce devis n’est plus valable en ligne."}
          {q.org.phone && <> Contactez {q.org.name} au <strong className="text-ink">{q.org.phone}</strong>.</>}
        </p>
      )}
      <footer className="border-t border-line pt-6 text-xs text-muted print:hidden">
        Devis transmis avec <strong className="text-ink">Homeco Maintenance</strong> · <Link href="/confidentialite" className="underline">Confidentialité</Link>
      </footer>
    </main>
  );
}
