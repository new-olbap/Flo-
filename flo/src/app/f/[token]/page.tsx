import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import FactureDocument, { type Facture } from "@/components/FactureDocument";
import PrintButton from "@/components/PrintButton";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Ma facture", robots: { index: false } };

type Ref = { number: number; issued_on: string } | null;

// Page du client (lien secret reçu par e-mail, SMS ou WhatsApp) : sa facture ou son avoir, à enregistrer en PDF.
export default async function MaFacture({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[0-9a-f]{32}$/.test(token)) notFound();
  const { data } = await (await createClient()).rpc("client_invoice", { p_token: token });
  if (!data) notFound();
  const f = data as Facture & { credit_for: Ref; credited_by: Ref; timezone: string };
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <p className="text-sm text-muted">{f.credit_for ? "Avoir" : "Facture"} de <strong className="text-ink">{f.seller.name}</strong></p>
        <PrintButton />
      </div>
      <FactureDocument f={f} tz={f.timezone} creditFor={f.credit_for} creditedBy={f.credited_by} />
      <footer className="border-t border-line pt-6 text-xs text-muted print:hidden">
        Document transmis avec <strong className="text-ink">Homeco Maintenance</strong> · <Link href="/confidentialite" className="underline">Confidentialité</Link>
      </footer>
    </main>
  );
}
