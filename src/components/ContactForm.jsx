"use client";
import Link from "next/link";
import { useState } from "react";
import { CheckCircle2, Send } from "lucide-react";
import { apiFetch } from "@/lib/client";
import { Button, Field, useToast } from "./ui";
export default function ContactForm() {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(null);
  const toast = useToast();
  if (sent)
    return (
      <section className="contact-confirmation panel" role="status">
        <CheckCircle2 size={38} />
        <h2>Thanks for reaching out.</h2>
        <p>{sent}</p>
        <Button variant="secondary" onClick={() => setSent(null)}>
          Send another message
        </Button>
      </section>
    );
  return (
    <form
      className="contact-form panel"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        const form = new FormData(event.currentTarget);
        setBusy(true);
        try {
          const result = await apiFetch("/api/contact", {
            method: "POST",
            body: JSON.stringify(Object.fromEntries(form)),
          });
          setSent(result.message);
          toast.success("Your message has been received.");
        } catch (error) {
          toast.error(error.message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2>Send us a message</h2>
      <p>Tell us a little about what you need.</p>
      <div className="form-grid">
        <Field label="Your name" required>
          <input
            className="control"
            name="name"
            autoComplete="name"
            required
            minLength={2}
            maxLength={120}
            placeholder="Your full name"
          />
        </Field>
        <Field label="Email address" required>
          <input
            className="control"
            name="email"
            type="email"
            autoComplete="email"
            required
            maxLength={200}
            placeholder="you@example.com"
          />
        </Field>
        <Field label="What is it about?" className="form-full" required>
          <select className="control" name="subject">
            {[
              "General question",
              "Student account",
              "Learning resources",
              "Privacy request",
              "Other",
            ].map((subject) => (
              <option key={subject}>{subject}</option>
            ))}
          </select>
        </Field>
        <Field label="Your message" required className="form-full">
          <textarea
            className="control"
            name="message"
            rows={6}
            required
            minLength={10}
            maxLength={5000}
            placeholder="How can we help? Please leave out passwords or other sensitive account details."
          />
        </Field>
      </div>
      <p className="contact-privacy-note">
        We’ll use your email to respond to this request. Read our{" "}
        <Link href="/privacy">Privacy notice</Link>.
      </p>
      <Button type="submit" busy={busy}>
        <Send size={16} />
        {busy ? "Sending message" : "Send message"}
      </Button>
    </form>
  );
}
