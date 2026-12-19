import Link from "next/link";
import { primaryBtn } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="relative grid min-h-[70vh] place-items-center overflow-hidden px-4 text-center">
      <div>
        <p className="text-7xl font-black tracking-tight text-brand">404</p>
        <h1 className="mt-2 text-2xl font-bold">Page introuvable</h1>
        <p className="mt-2 text-muted">Cette page n’existe pas ou n’est plus disponible.</p>
        <Link href="/" className={`${primaryBtn} mt-6 inline-block`}>Retour à l’accueil</Link>
      </div>
    </main>
  );
}
