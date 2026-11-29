"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  CreditCard,
  LockKeyhole,
  Smartphone,
} from "lucide-react";
import { apiFetch, useApi } from "@/lib/client";
import { usePlatform } from "./PlatformContext";
import { Button, LoadError, PageLoader, useToast } from "./ui";
import { MotionSection } from "./MotionPrimitives";
import CoffeeIcon from "./CoffeeIcon";

const money = (minor) =>
  new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: "KES",
    maximumFractionDigits: 2,
  }).format(minor / 100);
const labels = {
  paid: "Confirmed",
  pending: "Awaiting payment",
  initializing: "Preparing payment",
  failed: "Not completed",
  abandoned: "Not completed",
  refunded: "Reversed",
};
export function SupportCard() {
  return (
    <MotionSection
      className="support-banner panel"
      aria-labelledby="support-card-title"
    >
      <span className="support-coffee" aria-hidden="true">
        <CoffeeIcon size={32} />
      </span>
      <div>
        <span className="eyebrow">A little encouragement</span>
        <h2 id="support-card-title">Finding OpenLearn useful?</h2>
        <p>
          If you’d like to help keep it growing, you can buy us a coffee. Choose
          an amount that feels right for you.
        </p>
      </div>
      <a
        href="/api/support/coffee"
        target="_blank"
        rel="noopener noreferrer"
        className="btn btn-secondary dashboard-home-action"
      >
        <CoffeeIcon size={20} />
        Buy me a coffee
      </a>
    </MotionSection>
  );
}
export default function SupportCheckout() {
  const { user } = usePlatform(),
    toast = useToast(),
    search = useSearchParams();
  const { data, loading, error, refresh } = useApi("/api/support");
  const [amount, setAmount] = useState("100"),
    [busy, setBusy] = useState(false),
    [checking, setChecking] = useState(null);
  const checkoutKey = useRef(null),
    checked = useRef(null);
  const minor = /^\d+(?:\.\d{0,2})?$/.test(amount)
    ? Math.round(Number(amount) * 100)
    : 0;
  const configuration = data?.configuration;
  const verify = async (reference) => {
    setChecking(reference);
    try {
      const { contribution } = await apiFetch("/api/support/verify", {
        method: "POST",
        body: JSON.stringify({ reference }),
      });
      if (contribution.status === "paid")
        toast.success(
          contribution.mode === "test"
            ? "Test payment confirmed. No live contribution was collected."
            : "Thank you. Your contribution has been confirmed.",
        );
      else if (contribution.status === "refunded")
        toast.info("This payment has been reversed.");
      else
        toast.info(
          "This payment is not confirmed yet. You can check again shortly.",
        );
      refresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setChecking(null);
    }
  };
  useEffect(() => {
    if (!data || checked.current) return;
    const reference = search.get("reference");
    if (
      reference &&
      /^ol_support_[a-f0-9]{32}$/.test(reference) &&
      configuration.enabled
    ) {
      checked.current = reference;
      verify(reference);
    } else if (search.get("cancelled") === "1") {
      checked.current = "cancelled";
      toast.info("Payment cancelled. You can come back whenever you like.");
    }
  }, [data, search]);
  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (!minor || minor < 100 || minor > 10000000) {
      toast.error("Choose an amount from KSh 1 to KSh 100,000.");
      return;
    }
    setBusy(true);
    checkoutKey.current ||= crypto.randomUUID();
    try {
      const result = await apiFetch("/api/support/checkout", {
        method: "POST",
        body: JSON.stringify({ amount, checkoutKey: checkoutKey.current }),
      });
      if (result.authorizationUrl)
        window.location.assign(result.authorizationUrl);
      else {
        toast.success("This contribution is already confirmed. Thank you.");
        refresh();
        setBusy(false);
      }
    } catch (err) {
      toast.error(err.message);
      checkoutKey.current = null;
      setBusy(false);
      refresh();
    }
  };
  if (loading) return <PageLoader />;
  if (error) return <LoadError onRetry={refresh} />;
  if (!configuration.enabled)
    return (
      <div className="support-page">
        <div className="page-heading">
          <div>
            <span className="eyebrow">Buy me a coffee</span>
            <h1>A little encouragement, together.</h1>
            <p>Thank you for helping us build a useful place to learn.</p>
          </div>
        </div>
        <MotionSection className="support-external">
          <span className="support-external-mark" aria-hidden="true">
            <CoffeeIcon size={44} />
          </span>
          <h2>Finding OpenLearn useful?</h2>
          <p>
            A small contribution can help us look after the platform and its
            learning resources. Supporting is always optional.
          </p>
          <a
            href={data.coffee.href}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary"
          >
            <CoffeeIcon size={21} />
            Buy me a coffee
            <ArrowUpRight size={16} />
          </a>
          <small>
            {data.coffee.configured
              ? "Choose the amount you’re comfortable with on Buy Me a Coffee. Opens in a new tab."
              : "Opens the Buy Me a Coffee homepage. Our personal support page is coming soon."}
          </small>
          <Link href="/dashboard/library" className="support-contact">
            Back to your learning library
            <ArrowRight size={14} />
          </Link>
        </MotionSection>
      </div>
    );
  return (
    <div className="support-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Buy me a coffee</span>
          <h1>A little support goes a long way.</h1>
          <p>
            Help us care for the library, maintain OpenLearn, and keep making it
            more useful.
          </p>
        </div>
      </div>
      <div className="support-checkout-grid">
        <MotionSection
          className="support-amount-panel panel"
          aria-labelledby="support-amount-title"
        >
          <div className="support-form-heading">
            <span className="support-coffee">
              <CoffeeIcon size={30} />
            </span>
            <div>
              <h2 id="support-amount-title">Choose what feels right.</h2>
              <p>A one-time contribution, at your own pace.</p>
            </div>
          </div>
          <form onSubmit={submit}>
            <fieldset disabled={busy}>
              <legend>Choose an amount</legend>
              <div className="support-presets">
                {configuration.suggested.map((value) => (
                  <button
                    type="button"
                    aria-pressed={amount === String(value)}
                    key={value}
                    onClick={() => {
                      setAmount(String(value));
                      checkoutKey.current = null;
                    }}
                  >
                    KSh {value}
                  </button>
                ))}
              </div>
            </fieldset>
            <label className="field" htmlFor="support-amount">
              <span>Or enter your own amount</span>
              <div className="support-amount-input">
                <span aria-hidden="true">KSh</span>
                <input
                  id="support-amount"
                  disabled={busy}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={amount}
                  maxLength={12}
                  onChange={(event) => {
                    setAmount(event.target.value);
                    checkoutKey.current = null;
                  }}
                  aria-describedby="support-amount-help"
                  required
                />
              </div>
            </label>
            <p id="support-amount-help" className="support-field-note">
              From KSh {configuration.minimum}. Every contribution is
              appreciated.
            </p>
            <div className="support-summary">
              <span>Your contribution</span>
              <strong>{money(minor)}</strong>
              <small>One time · Kenyan shillings</small>
            </div>
            {configuration.enabled && configuration.mode === "test" && (
              <p className="support-setup-note" role="status">
                Test checkout is active. These payments do not collect live
                funds.
              </p>
            )}
            {!configuration.enabled && (
              <p className="support-setup-note" role="status">
                We’re getting support payments ready. Please check back soon—and
                thank you for wanting to help.
              </p>
            )}
            <Button
              type="submit"
              busy={busy}
              disabled={
                !configuration.enabled ||
                user.role !== "student" ||
                Boolean(checking)
              }
              className="support-pay-button"
            >
              <LockKeyhole size={16} />
              Continue to secure payment <ArrowRight size={16} />
            </Button>
            <p className="support-provider-note">
              <CreditCard size={15} />
              <Smartphone size={15} />
              <span>
                Available payment methods are shown by Paystack at checkout.
              </span>
            </p>
          </form>
        </MotionSection>
        <MotionSection
          className="support-explanation"
          aria-labelledby="support-why-title"
        >
          <span className="eyebrow">Made possible together</span>
          <h2 id="support-why-title">
            An optional thank-you. A meaningful difference.
          </h2>
          <p>
            OpenLearn is a place for useful notes, thoughtful practice, and
            those small moments when something finally makes sense. Your support
            helps us look after that space.
          </p>
          <ul>
            <li>
              <CheckCircle2 size={18} />
              <span>Help maintain the platform and its resource library.</span>
            </li>
            <li>
              <CheckCircle2 size={18} />
              <span>Choose an amount you’re comfortable with.</span>
            </li>
            <li>
              <CheckCircle2 size={18} />
              <span>
                Your learning access stays the same whether you contribute or
                not.
              </span>
            </li>
          </ul>
          <div className="support-trust-note">
            <LockKeyhole size={20} />
            <div>
              <strong>Payment details stay with the provider.</strong>
              <p>
                Paystack handles the payment step. OpenLearn doesn’t collect
                your card details or mobile-money PIN. We confirm the payment
                with the provider before marking it as received.
              </p>
            </div>
          </div>
          <Link className="support-contact" href="/contact">
            A question about a contribution? Get in touch{" "}
            <ArrowRight size={14} />
          </Link>
        </MotionSection>
      </div>
      {data.contributions.length > 0 && (
        <section
          className="support-history"
          aria-labelledby="support-history-title"
        >
          <div className="section-heading">
            <h2 id="support-history-title">Your recent contributions</h2>
            <span>Only visible to you and authorized administrators</span>
          </div>
          <div className="panel">
            {data.contributions.map((item) => (
              <article key={item.id}>
                <div>
                  <strong>
                    {money(item.amount)}
                    {item.mode === "test" && (
                      <span className="support-test-badge">Test</span>
                    )}
                  </strong>
                  <small>
                    {new Date(item.createdAt).toLocaleDateString()} ·{" "}
                    {item.reference}
                  </small>
                </div>
                <span className={`support-state support-state-${item.status}`}>
                  {labels[item.status] || "Awaiting confirmation"}
                </span>
                {configuration.enabled &&
                  item.mode === configuration.mode &&
                  item.status !== "refunded" && (
                    <Button
                      variant="secondary"
                      busy={checking === item.reference}
                      disabled={Boolean(checking)}
                      onClick={() => verify(item.reference)}
                    >
                      Check status
                    </Button>
                  )}
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
