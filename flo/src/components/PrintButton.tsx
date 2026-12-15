"use client";
import { Printer } from "lucide-react";
import { primaryBtn } from "@/components/ui";

// « Enregistrer en PDF » est proposé par la fenêtre d'impression du téléphone ou de l'ordinateur.
export default function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className={`${primaryBtn} flex items-center gap-2 print:hidden`}>
      <Printer size={18} aria-hidden /> Imprimer ou enregistrer en PDF
    </button>
  );
}
