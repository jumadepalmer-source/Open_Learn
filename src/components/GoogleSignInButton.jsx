"use client";
import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";
import LoadingSpinner from "./LoadingSpinner";
import LoadingDots from "./LoadingDots";
import { apiFetch } from "@/lib/client";
import { mountGoogleSignInButton } from "@/lib/google-sign-in";

export default function GoogleSignInButton({
  next = "/dashboard",
  onSuccess,
  onError,
}) {
  const container = useRef(null);
  const callbacks = useRef({ onSuccess, onError });
  callbacks.current = { onSuccess, onError };
  const [scriptReady, setScriptReady] = useState(false);
  const [challenge, setChallenge] = useState(null);
  const [unavailable, setUnavailable] = useState(false);
  const [working, setWorking] = useState(false);
  const [useFedcm, setUseFedcm] = useState(true);
  const active = useRef(false);
  const challengeAbort = useRef(null);
  const unavailableReported = useRef(false);
  useEffect(() => {
    if (unavailable && !unavailableReported.current) {
      callbacks.current.onError?.(
        "Google sign-in could not load. Try again or continue in this tab.",
      );
    }
    unavailableReported.current = unavailable;
  }, [unavailable]);
  const refresh = useCallback(async () => {
    challengeAbort.current?.abort();
    const controller = new AbortController();
    challengeAbort.current = controller;
    setUnavailable(false);
    try {
      const data = await apiFetch("/api/auth/google/popup", {
        signal: controller.signal,
      });
      if (!controller.signal.aborted) setChallenge(data);
    } catch {
      if (!controller.signal.aborted) setUnavailable(true);
    }
  }, []);
  useEffect(() => {
    active.current = true;
    refresh();
    if (window.google?.accounts?.id) setScriptReady(true);
    return () => {
      active.current = false;
      challengeAbort.current?.abort();
    };
  }, [refresh]);
  useEffect(() => {
    if (scriptReady) return;
    const timer = setTimeout(() => setUnavailable(true), 15000);
    return () => clearTimeout(timer);
  }, [scriptReady]);
  useEffect(() => {
    if (!scriptReady || !challenge || !container.current) return;
    const identity = window.google?.accounts?.id;
    if (!identity?.renderButton) {
      setUnavailable(true);
      return;
    }
    let button;
    let observer;
    try {
      button = mountGoogleSignInButton({
        identity,
        container: container.current,
        clientId: challenge.clientId,
        nonce: challenge.nonce,
        useFedcm,
        onError: () =>
          callbacks.current.onError?.(
            "Google sign-in did not finish. Please try again.",
          ),
        onCredential: async (credential) => {
          setWorking(true);
          try {
            const data = await apiFetch("/api/auth/google/popup", {
              method: "POST",
              body: JSON.stringify({ credential, csrf: challenge.csrf }),
            });
            if (active.current) callbacks.current.onSuccess?.(data.user);
          } catch (error) {
            if (active.current) {
              callbacks.current.onError?.(error.message);
              await refresh();
            }
          } finally {
            if (active.current) setWorking(false);
          }
        },
      });
      observer = new ResizeObserver(() => {
        try {
          button.resize();
        } catch {
          setUnavailable(true);
        }
      });
      observer.observe(container.current);
    } catch {
      setUnavailable(true);
    }
    return () => {
      observer?.disconnect();
      button?.dispose();
    };
  }, [challenge, scriptReady, refresh, useFedcm]);
  const ready = Boolean(scriptReady && challenge && !unavailable && !working);
  return (
    <div className="google-sign-in-host">
      <Script
        id="google-identity-services"
        src="https://accounts.google.com/gsi/client"
        strategy="afterInteractive"
        onReady={() => {
          setScriptReady(true);
          setUnavailable(false);
        }}
        onError={() => setUnavailable(true)}
      />
      <div
        ref={container}
        className="google-sign-in-control"
        style={{ display: ready ? "block" : "none" }}
      />
      {!ready && (
        <button
          type="button"
          className="google-loading-button"
          disabled
          aria-busy={!unavailable}
        >
          {!unavailable && <LoadingSpinner size={16} />}
          {working
            ? "Signing you in"
            : unavailable
              ? "Google sign-in unavailable"
              : "Loading Google sign-in"}
          {!unavailable && <LoadingDots />}
        </button>
      )}
      {!working && (
        <div className="google-chooser-options">
          {useFedcm && ready && (
            <button type="button" onClick={() => setUseFedcm(false)}>
              Use the standard Google popup
            </button>
          )}
          {!useFedcm && ready && (
            <span>Continue with Google above to choose your account.</span>
          )}
          <p className="mt-3 text-center text-xs leading-6 text-muted">
            {unavailable ? (
              <>
                <button
                  type="button"
                  className="font-semibold text-brand underline underline-offset-2"
                  onClick={() => window.location.reload()}
                >
                  Try again
                </button>{" "}
                or{" "}
              </>
            ) : (
              <>If the popup doesn’t open, </>
            )}
            <a
              className="font-semibold text-brand underline underline-offset-2"
              href={`/api/auth/google?next=${encodeURIComponent(next)}`}
            >
              continue in this tab
            </a>
            .
          </p>
        </div>
      )}
    </div>
  );
}
