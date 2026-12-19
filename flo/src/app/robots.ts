import type { MetadataRoute } from "next";

// Outil interne : aucune page à référencer dans les moteurs de recherche.
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}
