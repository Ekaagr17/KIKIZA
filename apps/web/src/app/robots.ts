import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: [
          "/",
          "/learn",
          "/learn/",
          "/visualize",
          "/practice",
          "/assessments",
          "/curriculum",
          "/revision",
        ],
        disallow: [
          "/api/",
          "/account",
          "/admin",
          "/dashboard",
          "/progress",
          "/login",
          "/register",
          "/assessments/sessions/",
        ],
      },
      {
        userAgent: [
          "Googlebot",
          "Bingbot",
          "GPTBot",
          "OAI-SearchBot",
          "ChatGPT-User",
          "ClaudeBot",
          "PerplexityBot",
        ],
        allow: "/",
        disallow: ["/api/", "/account", "/admin", "/dashboard", "/progress"],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
