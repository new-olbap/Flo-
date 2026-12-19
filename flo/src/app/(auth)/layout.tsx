import Link from "next/link";
import Logo from "@/components/Logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-screen place-items-center bg-[radial-gradient(ellipse_at_top,rgb(29_78_216/0.10),transparent_60%)] px-4 py-10">
      <div className="glass w-full max-w-md p-8">
        <p className="mb-6"><Logo size={40} /></p>
        {children}
        <p className="mt-6 border-t border-line pt-4 text-center text-xs text-muted">
          <Link href="/cgu" className="underline">Conditions d’utilisation</Link> · <Link href="/confidentialite" className="underline">Confidentialité</Link> · <Link href="/mentions-legales" className="underline">Mentions légales</Link>
        </p>
      </div>
    </main>
  );
}
