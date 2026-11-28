// Adapted from the owner's Multiplayer Google button. The real Google-rendered
// control opens its account chooser from the user's gesture.
export function mountGoogleSignInButton({
  identity,
  container,
  clientId,
  nonce,
  onCredential,
  onError,
  useFedcm = true,
}) {
  let disposed = false;
  let credentialHandled = false;
  let renderedWidth = 0;
  identity.initialize({
    client_id: clientId,
    nonce,
    ux_mode: "popup",
    auto_select: false,
    // Match Multiplayer's browser-native account chooser. The caller also
    // offers Google's standard popup when a browser cannot complete FedCM.
    use_fedcm_for_button: useFedcm,
    button_auto_select: false,
    callback: (response) => {
      if (disposed || credentialHandled) return;
      if (
        typeof response?.credential === "string" &&
        response.credential.trim()
      ) {
        credentialHandled = true;
        onCredential(response.credential);
      } else onError();
    },
  });
  const resize = () => {
    if (disposed) return;
    const available = container.getBoundingClientRect().width;
    if (!Number.isFinite(available) || available <= 0) return;
    const width = Math.max(1, Math.min(300, Math.floor(available)));
    if (width === renderedWidth) return;
    container.replaceChildren();
    identity.renderButton(container, {
      type: "standard",
      theme: "outline",
      size: "large",
      text: "continue_with",
      shape: "pill",
      logo_alignment: "center",
      width,
    });
    renderedWidth = width;
  };
  resize();
  return {
    resize,
    dispose: () => {
      disposed = true;
      container.replaceChildren();
    },
  };
}
