import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Imports de fichiers (clients, catalogue Excel jusqu’à 4 Mo, la limite de Vercel) ; par défaut : 1 Mo.
  experimental: { serverActions: { bodySizeLimit: "5mb" } },
};

export default nextConfig;
