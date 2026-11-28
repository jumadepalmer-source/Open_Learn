let sourceId;

// A BroadcastChannel also delivers to other channel objects in the sending
// page. Ignore that echo so logout causes one navigation, to the right login.
export function sessionSourceId() {
  if (typeof window === "undefined") return null;
  return (sourceId ||= crypto.randomUUID());
}
