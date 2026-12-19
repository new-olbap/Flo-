import { ExternalLink } from "lucide-react";
import Card from "@/components/Card";
import CopyButton from "@/components/CopyButton";
import { Notice, primaryBtn, secondaryBtn } from "@/components/ui";
import { bookingUrl } from "@/lib/booking";
import { getSession } from "@/lib/supabase/server";
import { setBookingEnabled } from "./actions";

export default async function Reservations({ searchParams }: { searchParams: Promise<{ erreur?: string; info?: string }> }) {
  const session = (await getSession())!;
  const org = session.organization!;
  const url = await bookingUrl(org.slug);
  const canEdit = session.role === "owner" || session.role === "admin";

  return (
    <main className="space-y-5">
      <Card className="space-y-4">
        <h1 className="text-2xl font-bold">Formulaire de demande</h1>
        <p className="text-sm text-muted">Partagez ce lien sur votre site, votre fiche Google, vos factures ou dans votre signature d’e-mail : vos clients demandent un entretien ou un dépannage (SAV), et la demande arrive dans « Demandes ». Ils ne choisissent pas de créneau : vous planifiez avec le bon technicien. Les installations ne se demandent pas en ligne.</p>
        <Notice {...await searchParams} />
        <div className="break-all border border-line bg-surface px-4 py-3 font-mono text-sm">{url}</div>
        <div className="flex flex-wrap gap-2">
          <CopyButton text={url} />
          <a href={url} target="_blank" rel="noopener noreferrer" className={`${secondaryBtn} flex items-center gap-2`}><ExternalLink size={16} aria-hidden /> Voir ma page</a>
          {canEdit && (
            <form action={setBookingEnabled}>
              <input type="hidden" name="on" value={org.booking_enabled ? "0" : "1"} />
              <button className={org.booking_enabled ? secondaryBtn : primaryBtn}>{org.booking_enabled ? "Fermer le formulaire" : "Ouvrir le formulaire"}</button>
            </form>
          )}
        </div>
        <p className={`text-sm font-semibold ${org.booking_enabled ? "" : "text-accent-2"}`}>
          {org.booking_enabled ? "Le formulaire est ouvert." : "Le formulaire est fermé : la page affiche « introuvable »."}
        </p>
      </Card>
    </main>
  );
}
