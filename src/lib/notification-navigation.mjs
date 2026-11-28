export function notificationRoute(value, origin) {
  if (
    typeof value !== "string" ||
    value.includes("\\") ||
    /[\u0000-\u001f]/.test(value)
  )
    return null;
  try {
    const url = new URL(value, origin);
    return url.origin === origin &&
      !url.username &&
      !url.password &&
      /^\/dashboard(?:\/|$)/.test(url.pathname)
      ? url.pathname + url.search + url.hash
      : null;
  } catch {
    return null;
  }
}

export function handleNotificationNavigation(
  event,
  { origin, navigate, onOpen },
) {
  if (
    event.data?.type !== "OPENLEARN_NOTIFICATION_OPEN" ||
    (event.origin && event.origin !== origin)
  )
    return false;
  const route = notificationRoute(event.data.href, origin);
  if (!route) return false;
  onOpen(route);
  navigate(route);
  event.ports?.[0]?.postMessage({
    type: "OPENLEARN_NOTIFICATION_HANDLED",
    requestId: event.data.requestId,
  });
  return true;
}
