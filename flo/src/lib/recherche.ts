// Même transformation que public.plain() en SQL (migration 0026) : sans accents ni majuscules.
export const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/œ/gi, "oe").replace(/æ/gi, "ae").toLowerCase();

// Une lettre pour une lettre (é → e, œ → o) : les positions restent celles du texte d'origine.
const lettre = (s: string) => Array.from(s, (ch) => (ch.normalize("NFD")[0] ?? ch).toLowerCase()).join("");

// Morceau d'un compte rendu autour du mot cherché, pour voir tout de suite pourquoi l'intervention est sortie.
export function extrait(texte: string, q: string, n = 140) {
  const t = texte.replace(/\s+/g, " ").trim();
  if (t.length <= n) return t;
  const i = Math.max(0, lettre(t).indexOf(lettre(q)));
  const debut = Math.max(0, Math.min(i - 40, t.length - n));
  return (debut > 0 ? "…" : "") + t.slice(debut, debut + n).trim() + (debut + n < t.length ? "…" : "");
}
