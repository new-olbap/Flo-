// Tournée : géocodage (Géoplateforme IGN, gratuit), distances et ordre de passage suggéré.
export type Point = { lat: number; lon: number };

// Adresse → coordonnées, ou null si introuvable. Réponse gardée 30 jours en cache (pas de colonne en base).
export async function geocode(address: string): Promise<Point | null> {
  try {
    const res = await fetch(`https://data.geopf.fr/geocodage/search?limit=1&q=${encodeURIComponent(address)}`, {
      next: { revalidate: 60 * 60 * 24 * 30 }, signal: AbortSignal.timeout(4000),
    });
    const f = (await res.json()).features?.[0];
    if (!f || f.properties.score < 0.5) return null;
    const [lon, lat] = f.geometry.coordinates;
    return { lat, lon };
  } catch {
    return null;
  }
}

// Distance à vol d'oiseau en km.
export function km(a: Point, b: Point) {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2
    + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

// Longueur d'un trajet (départ → arrêts dans l'ordre → retour au départ si `home`).
export function longueur(stops: Point[], home: Point | null) {
  const path = home ? [home, ...stops, home] : stops;
  return path.slice(1).reduce((s, p, i) => s + km(path[i], p), 0);
}

// Ordre suggéré : toujours l'arrêt le plus proche, puis amélioration 2-opt (inverse un segment tant que ça raccourcit).
// shortcut: heuristique, pas l'optimum garanti ; suffisant jusqu'à ~30 arrêts par jour.
export function ordreSuggere(stops: Point[], home: Point | null): number[] {
  const left = stops.map((_, i) => i);
  const order: number[] = [];
  let cur = home ?? stops[0];
  while (left.length) {
    let best = 0;
    left.forEach((i, j) => { if (km(cur, stops[i]) < km(cur, stops[left[best]])) best = j; });
    cur = stops[left[best]];
    order.push(...left.splice(best, 1));
  }
  const len = (o: number[]) => longueur(o.map((i) => stops[i]), home);
  for (let improved = true; improved;) {
    improved = false;
    for (let i = 0; i < order.length - 1; i++)
      for (let j = i + 1; j < order.length; j++) {
        const cand = [...order.slice(0, i), ...order.slice(i, j + 1).reverse(), ...order.slice(j + 1)];
        if (len(cand) < len(order) - 1e-9) { order.splice(0, order.length, ...cand); improved = true; }
      }
  }
  return order;
}

// Itinéraire Google Maps complet (départ = position du téléphone si pas d'adresse d'entreprise). Max 9 étapes intermédiaires.
export function lienItineraire(addresses: string[], home: string | null) {
  const dest = home ?? addresses[addresses.length - 1];
  const via = home ? addresses : addresses.slice(0, -1);
  const p = new URLSearchParams({ api: "1", destination: dest, travelmode: "driving" });
  if (home) p.set("origin", home);
  if (via.length) p.set("waypoints", via.slice(0, 9).join("|"));
  return `https://www.google.com/maps/dir/?${p}`;
}

export const lienWaze = (address: string) => `https://waze.com/ul?navigate=yes&q=${encodeURIComponent(address)}`;
