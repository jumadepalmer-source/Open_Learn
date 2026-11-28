export default function manifest() {
  return {
    id: "/",
    name: "OpenLearn Educational Platform",
    short_name: "OpenLearn",
    description: "Your learning resources, together.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    launch_handler: { client_mode: "navigate-existing" },
    background_color: "#f7f8fa",
    theme_color: "#17377a",
    orientation: "any",
    categories: ["education", "productivity"],
    prefer_related_applications: false,
    related_applications: [
      { platform: "webapp", url: "/manifest.webmanifest", id: "/" },
    ],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Resource library",
        url: "/dashboard/library",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
      },
      {
        name: "Saved resources",
        url: "/dashboard/saved",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
      },
    ],
  };
}
