// Morceaux communs aux documents imprimables (bon d'intervention, devis).
export type Org = { name: string; address: string | null; siret: string | null; trade: string | null; insurance?: string | null };

export function Entete({ org, titre, sousTitre }: { org: Org; titre: string; sousTitre: string }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
      <div className="text-sm">
        <p className="text-lg font-bold">{org.name}</p>
        {org.trade && <p>{org.trade}</p>}
        {org.address && <p>{org.address}</p>}
        {org.siret && <p>SIRET {org.siret.replace(/(\d{3})(\d{3})(\d{3})(\d{5})/, "$1 $2 $3 $4")}</p>}
        {org.insurance && <p>Assurance : {org.insurance}</p>}
      </div>
      <div className="text-right">
        <p className="text-2xl font-black">{titre}</p>
        <p className="text-sm text-muted">{sousTitre}</p>
      </div>
    </div>
  );
}

export const quand = (iso: string, tz: string) =>
  new Date(iso).toLocaleString("fr-FR", { timeZone: tz, dateStyle: "long", timeStyle: "short" });

export function SignatureBloc({ nom, image, le, tz, mention }: { nom: string; image: string; le: string; tz: string; mention: string }) {
  return (
    <div className="space-y-1 text-sm">
      <p className="font-semibold">{mention}</p>
      {/* eslint-disable-next-line @next/next/no-img-element -- image PNG en data:, pas d'optimisation possible */}
      <img src={image} alt={`Signature de ${nom}`} className="h-24 w-auto border border-line bg-white" />
      <p>Signé par {nom}, le {quand(le, tz)}</p>
    </div>
  );
}
