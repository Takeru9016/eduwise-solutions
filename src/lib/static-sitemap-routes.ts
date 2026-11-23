import type { MetadataRoute } from "next";

export type SitemapChangeFrequency = NonNullable<
  MetadataRoute.Sitemap[number]["changeFrequency"]
>;

export interface StaticSitemapRoute {
  changeFrequency: SitemapChangeFrequency;
  lastModified?: string;
  path: string;
  priority: number;
}

interface SourceManifest {
  courseBrochureLastModified?: string;
  routes: { lastModified?: string; path: string }[];
}

// Build-time discovery is bundled here: ISR needs neither Git nor source files.
const manifest: SourceManifest = JSON.parse(
  process.env.SITEMAP_SOURCE_MANIFEST ?? '{"routes":[]}'
);

export const COURSE_BROCHURE_LAST_MODIFIED =
  manifest.courseBrochureLastModified;

const YEARLY_PATHS = new Set(["/press", "/privacy", "/terms", "/refund"]);
const PRIMARY_PATHS = new Set(["/courses", "/pricing", "/certifications/aws"]);

export const STATIC_SITEMAP_ROUTES: StaticSitemapRoute[] = manifest.routes.map(
  (route) => {
    let changeFrequency: SitemapChangeFrequency = "monthly";
    let priority = 0.6;
    if (YEARLY_PATHS.has(route.path)) {
      changeFrequency = "yearly";
      priority = 0.4;
    }
    if (PRIMARY_PATHS.has(route.path)) {
      changeFrequency = "weekly";
      priority = 0.9;
    }
    if (route.path === "/blogs") {
      changeFrequency = "weekly";
      priority = 0.8;
    }
    if (route.path === "/") {
      changeFrequency = "daily";
      priority = 1;
    }
    return { ...route, changeFrequency, priority };
  }
);
