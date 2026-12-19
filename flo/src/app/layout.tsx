import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Homeco Maintenance",
  description: "Espace maintenance : clients, équipements, entretiens, SAV, tournées et devis.",
  // Code de validation Google Search Console (public : il est lu dans la page par Google).
  verification: { google: "KjmQ4ALU92Y-L4KkFCIf0MMwYVUAjyB4max9tEXRaBw" },
};

export const viewport: Viewport = { viewportFit: "cover", themeColor: "#f4f6fa" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body className="antialiased">{children}</body>
    </html>
  );
}
