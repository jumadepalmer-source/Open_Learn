/** @type {import('next').NextConfig} */
const nextConfig = {
  // Chromium must see the manifest in the initial document head. Streamed
  // metadata puts that link in the body, where app installation ignores it.
  htmlLimitedBots: /.*/,
  distDir:
    process.env.NEXT_DIST_DIR ||
    (process.env.NODE_ENV === "development" ? ".next-dev" : ".next"),
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          {
            key: "Cross-Origin-Opener-Policy",
            value: "same-origin-allow-popups",
          },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
  webpack: (config, { dev }) => {
    /*
     * Turn off webpack's filesystem cache in development.
     *
     * On Windows the pack files are frequently locked by the indexer or an
     * antivirus scanner mid-write, and webpack fails to rename them:
     *
     *   [webpack.cache.PackFileCacheStrategy] Caching failed for pack:
     *   ENOENT: rename '.next/cache/webpack/client-development/0.pack.gz_'
     *                -> '.next/cache/webpack/client-development/0.pack.gz'
     *
     * A half-written cache leaves the dev server serving a broken build, and
     * API routes start answering 404 while it recompiles - which shows up in
     * the app as a search that "ended without a result".
     *
     * The cost is slower cold rebuilds after a file change. The benefit is a
     * dev server that stays correct, which matters more here.
     * Production builds keep the cache: this only applies when `dev` is true.
     */
    if (dev) config.cache = false;
    return config;
  },
};

export default nextConfig;
