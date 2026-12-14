import type { MetadataRoute } from "next";
import { DISTRICTS } from "@/lib/districts";
import { CONFIG } from "@/lib/config";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: CONFIG.siteUrl, changeFrequency: "daily", priority: 1 },
    ...DISTRICTS.map((d) => ({
      url: `${CONFIG.siteUrl}/${d.slug}`,
      changeFrequency: "daily" as const,
      priority: 0.8,
    })),
  ];
}
