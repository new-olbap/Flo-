"use client";
import { useRef, useState } from "react";
import { inputCls } from "@/components/ui";
import type { Article } from "@/lib/catalogue";
import { chercherArticles } from "../../catalogue/actions";

type Trouve = Article & { id: string };
const PRIX = "[0-9 ]{1,9}([.,][0-9]{1,2})?";
const enSaisie = (c: number) => (c / 100).toFixed(2).replace(".", ","); // 89000 → « 890,00 »

// Lignes du devis. En tapant une désignation, les articles du catalogue sont proposés ;
// en choisir un recopie sa désignation et son prix de vente du fichier (rien n'est inventé : sans prix, le champ reste à remplir).
// lib/devis importe des fonctions serveur : le nombre de lignes arrive en prop.
const euros = (c: number) => (c / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });

export default function LignesDevis({ n }: { n: number }) {
  const [labels, setLabels] = useState<string[]>(() => Array(n).fill(""));
  const [prix, setPrix] = useState<string[]>(() => Array(n).fill(""));
  const [visibles, setVisibles] = useState(2); // 2 lignes au départ, « Ajouter une ligne » jusqu'à n
  const [ouvert, setOuvert] = useState<{ ligne: number; items: Trouve[]; actif: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const dernier = useRef(0);

  const set = (arr: string[], i: number, v: string) => arr.map((x, j) => (j === i ? v : x));
  function taper(i: number, v: string) {
    setLabels((l) => set(l, i, v));
    clearTimeout(timer.current);
    if (v.trim().length < 2) return setOuvert(null);
    timer.current = setTimeout(async () => {
      const n = ++dernier.current;
      const items = await chercherArticles(v);
      if (n === dernier.current) setOuvert(items.length ? { ligne: i, items, actif: 0 } : null); // ignore les réponses dépassées
    }, 250);
  }
  function choisir(i: number, a: Trouve) {
    setLabels((l) => set(l, i, [a.reference, a.designation].filter(Boolean).join(" – ").slice(0, 300)));
    if (a.unit_cents !== null) setPrix((p) => set(p, i, enSaisie(a.unit_cents!)));
    setOuvert(null);
  }
  function clavier(i: number, e: React.KeyboardEvent) {
    if (!ouvert || ouvert.ligne !== i) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const d = e.key === "ArrowDown" ? 1 : -1;
      setOuvert({ ...ouvert, actif: (ouvert.actif + d + ouvert.items.length) % ouvert.items.length });
    } else if (e.key === "Enter") { e.preventDefault(); choisir(i, ouvert.items[ouvert.actif]); }
    else if (e.key === "Escape") setOuvert(null);
  }

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">Lignes — prix hors taxes</legend>
      <p className="text-xs text-muted">Tapez quelques lettres d’un article (ex. « unité ») pour le retrouver dans le catalogue.</p>
      <div className="hidden grid-cols-[1fr_6rem_8rem] gap-2 text-xs text-muted sm:grid"><span>Désignation</span><span>Quantité</span><span>Prix unitaire (€)</span></div>
      {labels.slice(0, visibles).map((label, i) => {
        const liste = ouvert?.ligne === i ? ouvert : null;
        return (
          <div key={i} className="relative grid grid-cols-[1fr_5rem_7rem] gap-2 sm:grid-cols-[1fr_6rem_8rem]">
            <input name={`label_${i}`} aria-label={`Ligne ${i + 1} : désignation`} maxLength={300} required={i === 0} className={inputCls}
              placeholder={i === 0 ? "Ex. Unité intérieure 2,5 kW" : ""} value={label} autoComplete="off"
              role="combobox" aria-expanded={!!liste} aria-controls={`articles-${i}`} aria-autocomplete="list"
              aria-activedescendant={liste ? `article-${i}-${liste.actif}` : undefined}
              onChange={(e) => taper(i, e.target.value)} onKeyDown={(e) => clavier(i, e)} onBlur={() => setTimeout(() => setOuvert((o) => (o?.ligne === i ? null : o)), 150)} />
            <input name={`qty_${i}`} aria-label={`Ligne ${i + 1} : quantité`} inputMode="decimal" pattern="[0-9]{1,6}([.,][0-9]{1,2})?" placeholder="1" className={inputCls} />
            <input name={`price_${i}`} aria-label={`Ligne ${i + 1} : prix unitaire en euros`} inputMode="decimal" pattern={PRIX} required={i === 0} className={inputCls}
              placeholder="0" value={prix[i]} onChange={(e) => setPrix((p) => set(p, i, e.target.value))} />
            {liste && (
              <ul id={`articles-${i}`} role="listbox" aria-label="Articles du catalogue"
                className="absolute left-0 right-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-lg border border-line bg-white py-1 shadow-lg">
                {liste.items.map((a, j) => (
                  <li key={a.id} id={`article-${i}-${j}`} role="option" aria-selected={j === liste.actif}
                    onMouseDown={(e) => { e.preventDefault(); choisir(i, a); }}
                    className={`cursor-pointer px-3 py-2 text-sm ${j === liste.actif ? "bg-brand/10" : "hover:bg-surface"}`}>
                    <span className="flex justify-between gap-3">
                      <span className="min-w-0"><span className="font-mono text-xs text-muted">{a.reference}</span> {a.designation}</span>
                      <strong className="shrink-0">{a.unit_cents === null ? "sans prix" : euros(a.unit_cents)}</strong>
                    </span>
                    <span className="block text-xs text-muted">{[a.brand, a.cost_cents !== null && `achat ${euros(a.cost_cents)}`].filter(Boolean).join(" · ")}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
      {visibles < n && (
        <button type="button" onClick={() => setVisibles((v) => v + 1)} className="text-sm font-semibold text-brand hover:underline">+ Ajouter une ligne</button>
      )}
    </fieldset>
  );
}
