// Choix du technicien : parmi les créneaux libres, celui où l'intervention s'intègre le mieux dans la journée
// (le moins de détour, et le temps de rejoindre le chantier puis le rendez-vous suivant).
import { km, type Point } from "./tournee";

export type Arret = { debut: number; fin: number; p: Point | null; label: string }; // minutes depuis minuit, lieu
export type Creneau = { user_id: string; day: string; time: string };
export type Proposition = Creneau & { detour: number; trajetAvant: number; depuis: string; ensuite: string };

// shortcut: trajet estimé à vol d'oiseau × 1,3 à 45 km/h, + 5 min pour se garer ; brancher un calcul d'itinéraire (IGN) si les écarts gênent.
export const minutesDeTrajet = (a: Point, b: Point) => Math.round((km(a, b) * 1.3 * 60) / 45) + 5;
const hm = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

// `arrets` : rendez-vous déjà prévus, par technicien et par jour (clé `${user}|${day}`) ; `domiciles` : départ de la journée.
export function classer(creneaux: Creneau[], chantier: Point, duree: number,
  arrets: Map<string, Arret[]>, domiciles: Map<string, Point | null>, max = 8): Proposition[] {
  const out: Proposition[] = [];
  for (const c of creneaux) {
    const debut = hm(c.time), fin = debut + duree;
    const jour = (arrets.get(`${c.user_id}|${c.day}`) ?? []).filter((a) => a.p);
    const avant = jour.filter((a) => a.fin <= debut).at(-1), apres = jour.find((a) => a.debut >= fin);
    const maison = domiciles.get(c.user_id) ?? null;
    const de = avant?.p ?? maison, vers = apres?.p ?? maison;
    if (!de) continue; // ni rendez-vous avant ni domicile connu : impossible d'estimer le trajet
    const trajetAvant = minutesDeTrajet(de, chantier);
    if (avant && avant.fin + trajetAvant > debut) continue; // pas le temps d'arriver
    if (apres && fin + minutesDeTrajet(chantier, apres.p!) > apres.debut) continue; // en retard au rendez-vous suivant
    const detour = vers ? km(de, chantier) + km(chantier, vers) - km(de, vers) : km(de, chantier);
    out.push({ ...c, detour, trajetAvant, depuis: avant ? avant.label : "son domicile", ensuite: apres ? apres.label : "fin de journée" });
  }
  // Le moins de détour d'abord ; à 2 km près, le plus tôt. Deux propositions au plus par technicien et par jour.
  out.sort((a, b) => Math.round(a.detour / 2) - Math.round(b.detour / 2) || a.day.localeCompare(b.day) || a.time.localeCompare(b.time));
  const vus = new Map<string, number>();
  return out.filter((p) => {
    const k = `${p.user_id}|${p.day}`, n = vus.get(k) ?? 0;
    vus.set(k, n + 1);
    return n < 2;
  }).slice(0, max);
}
