"use client";
import { useRef, useState } from "react";
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  WandSparkles,
} from "lucide-react";
import { generateStaffPassword } from "@/lib/password-generator.mjs";
import { Field, useToast } from "./ui";

export default function InvitationPasswordFields({ disabled = false }) {
  const toast = useToast();
  const password = useRef(null),
    confirmation = useRef(null);
  const [mode, setMode] = useState("own"),
    [visible, setVisible] = useState(false),
    [copied, setCopied] = useState(false);
  function generate() {
    try {
      const value = generateStaffPassword();
      password.current.value = value;
      confirmation.current.value = value;
      password.current.dispatchEvent(new Event("input", { bubbles: true }));
      confirmation.current.dispatchEvent(new Event("input", { bubbles: true }));
      setMode("generated");
      setCopied(false);
      toast.success(
        "A strong password is ready. You can review it before submitting.",
      );
    } catch (error) {
      toast.error(error.message);
    }
  }
  return (
    <section
      className="invitation-password"
      aria-labelledby="invitation-password-title"
    >
      <div className="invitation-password-intro">
        <span>
          <KeyRound size={17} />
        </span>
        <div>
          <h2 id="invitation-password-title">A password that works for you.</h2>
          <p>
            Use your password manager’s suggestion, generate one here, or choose
            your own.
          </p>
        </div>
      </div>
      <fieldset className="invitation-password-options" disabled={disabled}>
        <legend className="sr-only">
          How would you like to create your password?
        </legend>
        <label className={mode === "own" ? "selected" : ""}>
          <input
            type="radio"
            name="passwordChoice"
            checked={mode === "own"}
            onChange={() => {
              if (mode === "generated") {
                password.current.value = "";
                confirmation.current.value = "";
              }
              setMode("own");
              setCopied(false);
              password.current?.focus();
            }}
            value="own"
          />
          <KeyRound size={15} />
          <span>Choose my own</span>
        </label>
        <label className={mode === "generated" ? "selected" : ""}>
          <input
            type="radio"
            name="passwordChoice"
            checked={mode === "generated"}
            onChange={generate}
            value="generated"
          />
          <WandSparkles size={15} />
          <span>Generate a password</span>
        </label>
      </fieldset>
      <div className="invitation-password-fields">
        <Field
          label="Choose a password"
          required
          hint="Use at least 10 characters."
        >
          <span className="invitation-password-input">
            <input
              ref={password}
              className="control"
              id="new-password"
              name="password"
              type={visible ? "text" : "password"}
              required
              minLength={10}
              maxLength={72}
              autoComplete="new-password"
              disabled={disabled}
              autoCapitalize="none"
              spellCheck={false}
              onInput={() => {
                setMode("own");
                setCopied(false);
              }}
            />
            <button
              type="button"
              onClick={() => setVisible((value) => !value)}
              aria-label={visible ? "Hide password" : "Show password"}
              aria-pressed={visible}
              disabled={disabled}
            >
              {visible ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </span>
        </Field>
        <Field label="Confirm your password" required>
          <input
            ref={confirmation}
            className="control"
            id="confirm-password"
            name="confirmPassword"
            type={visible ? "text" : "password"}
            required
            minLength={10}
            maxLength={72}
            autoComplete="new-password"
            disabled={disabled}
            autoCapitalize="none"
            spellCheck={false}
            onInput={() => {
              setMode("own");
              setCopied(false);
            }}
          />
        </Field>
      </div>
      {mode === "generated" && (
        <div className="invitation-generated-password">
          <span role="status">
            <Check size={14} />
            Both password fields are filled.
          </span>
          <div>
            <button type="button" disabled={disabled} onClick={generate}>
              <RefreshCw size={14} />
              Generate another
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(password.current.value);
                  setCopied(true);
                  toast.success("Password copied.");
                } catch {
                  setVisible(true);
                  password.current?.focus();
                  password.current?.select();
                  toast.info("Select and copy your password from the field.");
                }
              }}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? "Copied" : "Copy password"}
            </button>
          </div>
        </div>
      )}
      <p className="invitation-password-manager-note">
        Using Chrome? Its Google Password Manager may offer a strong password
        when you select the password field.
      </p>
    </section>
  );
}
