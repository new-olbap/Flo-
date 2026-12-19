"use client";

import { primaryBtn } from "@/components/ui";

// Affichée quand une page n'a pas pu lire ses données : mieux vaut le dire que montrer une liste vide.
export default function Erreur({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto max-w-md p-8 text-center" role="alert">
      <h1 className="text-xl font-bold">Impossible de charger cette page</h1>
      <p className="mt-2 text-muted">Les données n’ont pas pu être lues. Ce n’est pas une liste vide : rien n’est perdu, réessayez dans un instant.</p>
      <button type="button" onClick={reset} className={`${primaryBtn} mt-4`}>Réessayer</button>
      {error.digest && <p className="mt-4 text-xs text-muted">Si cela continue, transmettez ce code : {error.digest}</p>}
    </main>
  );
}
