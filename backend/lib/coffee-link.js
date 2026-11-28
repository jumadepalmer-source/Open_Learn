export function coffeeDestination(env = process.env) {
  const fallback = "https://buymeacoffee.com/";
  if (!env.BUY_ME_A_COFFEE_URL) return fallback;
  try {
    const url = new URL(env.BUY_ME_A_COFFEE_URL);
    if (
      url.protocol !== "https:" ||
      !["buymeacoffee.com", "www.buymeacoffee.com"].includes(url.hostname) ||
      url.username ||
      url.password ||
      url.port ||
      !/^\/(?:[A-Za-z0-9_-]{1,80}\/?)?$/.test(url.pathname)
    )
      return fallback;
    return `https://buymeacoffee.com${url.pathname}`;
  } catch {
    return fallback;
  }
}
