import { Entete, SignatureBloc, type Org } from "@/components/Document";
import { fmt } from "@/lib/dates";
import { euros, totaux, type Ligne } from "@/lib/devis";

export type Client = { first_name: string | null; last_name: string | null; address: string | null; phone?: string | null; email?: string | null };
type Doc = {
  title: string; lines: Ligne[]; tva_pct: number; notes: string | null;
  signer_name: string | null; signature: string | null; signed_at: string | null;
};
const num = (n: number) => n.toLocaleString("fr-FR");
const jour = (iso: string) => fmt(iso.slice(0, 10), { day: "numeric", month: "long", year: "numeric" });

// Corps commun du devis et de la facture (côté artisan, côté client, et à l'impression).
export default function DevisDocument({ d, org, client, tz, titre, dates, pied }: {
  d: Doc; org: Org; client: Client | null; tz: string; titre: string; dates: string; pied?: React.ReactNode;
}) {
  const t = totaux(d.lines, d.tva_pct);
  return (
    <article className="mx-auto max-w-3xl space-y-6 border border-line bg-white p-6 text-black print:max-w-none print:border-0 print:p-0">
      <Entete org={org} titre={titre} sousTitre={dates} />
      <div className="grid gap-4 text-sm sm:grid-cols-2">
        <div>
          <p className="font-semibold">Client</p>
          <p>{[client?.first_name, client?.last_name].filter(Boolean).join(" ") || "—"}</p>
          {client?.address && <p>{client.address}</p>}
          {client?.phone && <p>{client.phone}</p>}
          {client?.email && <p>{client.email}</p>}
        </div>
        <div>
          <p className="font-semibold">Objet</p>
          <p>{d.title}</p>
        </div>
      </div>
      <table className="w-full text-xs sm:text-sm">
        <thead className="border-b border-line text-left text-xs text-muted">
          <tr><th className="py-2 font-medium">Désignation</th><th className="py-2 pl-3 text-right font-medium">Qté</th><th className="py-2 pl-3 text-right font-medium">Prix unit. HT</th><th className="py-2 pl-3 text-right font-medium">Total HT</th></tr>
        </thead>
        <tbody className="divide-y divide-line">
          {d.lines.map((l, i) => (
            <tr key={i}>
              <td className="py-2 pr-2">{l.label}</td>
              <td className="py-2 pl-3 text-right">{num(l.qty)}</td>
              <td className="py-2 pl-3 text-right whitespace-nowrap">{euros(l.unit_cents)}</td>
              <td className="py-2 pl-3 text-right whitespace-nowrap">{euros(Math.round(l.qty * l.unit_cents))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="ml-auto w-full max-w-xs space-y-1 text-sm">
        <div className="flex justify-between"><dt>Total HT</dt><dd>{euros(t.ht)}</dd></div>
        {d.tva_pct > 0 && <div className="flex justify-between"><dt>TVA {num(d.tva_pct)} %</dt><dd>{euros(t.tva)}</dd></div>}
        <div className="flex justify-between border-t border-line pt-1 text-base font-bold"><dt>{d.tva_pct > 0 ? "Total TTC" : "Total à payer"}</dt><dd>{euros(t.ttc)}</dd></div>
      </dl>
      {d.tva_pct === 0 && <p className="text-xs">TVA non applicable, art. 293 B du CGI.</p>}
      {d.notes && <p className="whitespace-pre-line text-sm">{d.notes}</p>}
      {pied}
      {d.signature && d.signer_name && d.signed_at && (
        <SignatureBloc mention="Bon pour accord" nom={d.signer_name} image={d.signature} le={d.signed_at} tz={tz} />
      )}
    </article>
  );
}

export { jour };
