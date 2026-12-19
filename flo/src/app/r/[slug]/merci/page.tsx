import Link from "next/link";
import { Check } from "lucide-react";

export default async function Merci({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <main className="mx-auto grid min-h-[70vh] max-w-xl place-items-center px-4 text-center">
      <div className="space-y-4">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-brand text-white"><Check size={28} aria-hidden /></div>
        <h1 className="text-3xl font-bold">Demande envoyée</h1>
        <p className="text-muted">Merci, votre demande a bien été transmise. Nous vous recontactons pour convenir du rendez-vous.</p>
        <Link href={`/r/${slug}`} className="inline-block text-sm underline">Faire une autre demande</Link>
      </div>
    </main>
  );
}
