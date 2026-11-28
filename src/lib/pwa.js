export function isOpenLearnInstallation(app, origin) {
  if (app?.platform !== "webapp") return false;
  try {
    const manifest = new URL(app.url, origin);
    const id = new URL(app.id || "/", origin);
    return (
      manifest.origin === origin &&
      manifest.pathname === "/manifest.webmanifest" &&
      id.origin === origin &&
      id.pathname === "/"
    );
  } catch {
    return false;
  }
}
