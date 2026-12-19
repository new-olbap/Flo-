import Link from "next/link";
import Onglets from "@/components/Onglets";
import { ChevronLeft, ChevronRight, MapPin, MessageSquare, Navigation, Phone } from "lucide-react";
import Card from "@/components/Card";
import { primaryBtn, secondaryBtn } from "@/components/ui";
import { addDays, fmt, isIsoDate, todayIn } from "@/lib/dates";
import { createClient, getSession } from "@/lib/supabase/server";
import { geocode, lienItineraire, lienWaze, longueur, ordreSuggere, type Point } from "@/lib/tournee";
import type { AgendaRow } from "../agenda/types";

export default async function Tournee({ searchParams }: { searchParams: Promise<{ date?: string; qui?: string }> }) {
  const sp = await searchParams;
  const session = (await getSession())!;
  const today = todayIn(session.organization!.timezone);
  const date = isIsoDate(sp.date) ? sp.date : today;
  const qui = sp.qui ?? session.user.id; // id d'un membre, ou "tous"

  const sb = await createClient();
  const [{ data }, { data: org }] = await Promise.all([
    sb.rpc("agenda", { p_from: date, p_to: date }),
    sb.from("organizations").select("address").eq("id", session.organization!.id).single(),
  ]);
  const jour = ((data ?? []) as AgendaRow[]).filter((a) => a.status !== "cancelled");
  const equipe = [...new Map(jour.map((a) => [a.staff_id, a.staff_name ?? "Sans nom"])).entries()];
  const rdv = jour.filter((a) => qui === "tous" || a.staff_id === qui);

  const depot: string | null = org?.address?.trim() || null;
  const [home, ...coords] = await Promise.all([depot ? geocode(depot) : null, ...rdv.map((a) => a.customer_address ? geocode(a.customer_address) : null)]);
  const situes = rdv.map((a, i) => ({ a, p: coords[i] })).filter((s): s is { a: AgendaRow; p: Point } => s.p !== null);
  const actuel = longueur(situes.map((s) => s.p), home);
  const ordre = ordreSuggere(situes.map((s) => s.p), home);
  const gain = actuel - longueur(ordre.map((i) => situes[i].p), home);
  const adresses = rdv.flatMap((a) => (a.customer_address ? [a.customer_address] : []));
  const url = (d: string, q = qui) => `/tournee?date=${d}&qui=${q}`;
  const pill = (on: boolean) => `px-3 py-2 text-sm font-medium ${on ? "bg-brand text-white" : "bg-surface text-muted hover:text-ink"}`;

  return (
    <main className="space-y-5">
      <Onglets groupe="planning" actif="/tournee" />
      <Card className="space-y-4">
        <h1 className="text-2xl font-bold first-letter:uppercase">Tournée du {fmt(date, { weekday: "long", day: "numeric", month: "long" })}</h1>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-1">
            <Link href={url(addDays(date, -1))} aria-label="Jour précédent" className={secondaryBtn}><ChevronLeft size={18} /></Link>
            <Link href={url(today)} className={secondaryBtn}>Aujourd’hui</Link>
            <Link href={url(addDays(date, 1))} aria-label="Jour suivant" className={secondaryBtn}><ChevronRight size={18} /></Link>
          </div>
          <nav className="flex flex-wrap gap-1" aria-label="Personne">
            <Link href={url(date, session.user.id)} aria-current={qui === session.user.id ? "page" : undefined} className={pill(qui === session.user.id)}>Ma tournée</Link>
            {equipe.filter(([id]) => id !== session.user.id).map(([id, nom]) => (
              <Link key={id} href={url(date, id)} aria-current={qui === id ? "page" : undefined} className={pill(qui === id)}>{nom}</Link>
            ))}
            <Link href={url(date, "tous")} aria-current={qui === "tous" ? "page" : undefined} className={pill(qui === "tous")}>Toute l’équipe</Link>
          </nav>
        </div>
      </Card>

      {rdv.length === 0 ? (
        <Card><p className="text-muted">Aucun rendez-vous ce jour-là.</p></Card>
      ) : (
        <>
          <Card className="space-y-3">
            <p>
              <strong>{rdv.length} arrêt{rdv.length > 1 ? "s" : ""}</strong>
              {situes.length > 0 && <> · environ <strong>{Math.round(actuel)} km</strong> à vol d’oiseau{home ? " (aller-retour depuis l’entreprise)" : ""}</>}
            </p>
            {adresses.length > 0 && (
              <a href={lienItineraire(adresses, depot)} target="_blank" rel="noopener" className={`${primaryBtn} inline-flex items-center gap-2`}>
                <Navigation size={18} aria-hidden /> Ouvrir l’itinéraire dans Google Maps
              </a>
            )}
            {adresses.length > 9 && <p className="text-sm text-muted">Google Maps n’affiche que les 9 premiers arrêts.</p>}
            {gain >= 2 && (
              <div className="border-l-2 border-accent-2 bg-accent-2/10 p-3 text-sm">
                <p>
                  Dans cet ordre, vous feriez environ <strong>{Math.round(gain)} km de moins</strong> :{" "}
                  {ordre.map((i) => situes[i].a.customer_name ?? "Client").join(" → ")}.
                </p>
                <p className="mt-1 text-muted">Pensez à déplacer les horaires dans l’agenda si vous changez l’ordre.</p>
              </div>
            )}
            {!depot && <p className="text-sm text-muted">Ajoutez l’adresse de l’entreprise dans <Link href="/parametres" className="underline">Paramètres</Link> pour calculer l’aller-retour.</p>}
          </Card>

          <ol className="space-y-3">
            {rdv.map((a, i) => (
              <li key={a.id}>
                <Card className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm text-muted">{i + 1}. {a.start_time} – {a.end_time}{qui === "tous" && a.staff_name ? ` · ${a.staff_name}` : ""}{a.status === "pending" ? " · à confirmer" : ""}</p>
                    <Link href={`/agenda/${a.id}`} className="font-semibold hover:underline">{a.customer_name ?? "Sans client"}</Link>
                    {a.service_name && <p className="text-sm">{a.service_name}</p>}
                    {a.customer_address ? (
                      <p className="flex items-center gap-1 text-sm"><MapPin size={14} aria-hidden />{a.customer_address}
                        {!coords[i] && <span className="text-muted"> (adresse non trouvée sur la carte)</span>}</p>
                    ) : a.customer_id ? (
                      <Link href={`/clients/${a.customer_id}`} className="text-sm text-muted underline">Adresse manquante : compléter la fiche client</Link>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {a.customer_phone && <a href={`tel:${a.customer_phone.replace(/[^\d+]/g, "")}`} className={`${secondaryBtn} flex items-center gap-2`}><Phone size={16} aria-hidden /> Appeler</a>}
                    {a.customer_phone && (
                      <a href={`sms:${a.customer_phone.replace(/[^\d+]/g, "")}?&body=${encodeURIComponent(`Bonjour, ici ${session.organization!.name}. J’arrive pour notre rendez-vous de ${a.start_time.replace(":", "h")}.`)}`}
                        className={`${secondaryBtn} flex items-center gap-2`}><MessageSquare size={16} aria-hidden /> J’arrive</a>
                    )}
                    {a.customer_address && <a href={lienWaze(a.customer_address)} target="_blank" rel="noopener" className={secondaryBtn}>Waze</a>}
                    {a.customer_address && <a href={lienItineraire([a.customer_address], null)} target="_blank" rel="noopener" className={secondaryBtn}>Maps</a>}
                  </div>
                </Card>
              </li>
            ))}
          </ol>
        </>
      )}
    </main>
  );
}
