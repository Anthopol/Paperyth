import type { MetadataRoute } from "next";

/** Served at /manifest.webmanifest — makes Paperyth installable on phone and laptop. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Paperyth",
    short_name: "Paperyth",
    description: "Turn a research idea into a long, cited synthesis of real art research papers.",
    start_url: "/research/new",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#faf7f0",
    theme_color: "#2b2620",
    categories: ["education", "productivity", "books"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
    shortcuts: [
      { name: "New research", url: "/research/new" },
      { name: "Library", url: "/library" },
      { name: "Review", url: "/review" },
    ],
  };
}
