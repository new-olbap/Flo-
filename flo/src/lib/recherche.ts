// Morceau d'un compte rendu autour du mot cherché, pour voir tout de suite pourquoi l'intervention est sortie.
export function extrait(texte: string, q: string, n = 140) {
  const t = texte.replace(/\s+/g, " ").trim();
  if (t.length <= n) return t;
  const i = Math.max(0, t.toLowerCase().indexOf(q.toLowerCase()));
  const debut = Math.max(0, Math.min(i - 40, t.length - n));
  return (debut > 0 ? "…" : "") + t.slice(debut, debut + n).trim() + (debut + n < t.length ? "…" : "");
}
