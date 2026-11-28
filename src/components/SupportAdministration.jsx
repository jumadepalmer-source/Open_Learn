"use client";
import { Coffee, Heart, CheckCircle2 } from "lucide-react";
import { useApi } from "@/lib/client";
import { LoadError, PageLoader, EmptyState } from "./ui";
const money = (value) =>
  new Intl.NumberFormat("en-KE", { style: "currency", currency: "KES" }).format(
    value / 100,
  );
export default function SupportAdministration() {
  const { data, loading, error, refresh } = useApi("/api/admin/support");
  if (loading) return <PageLoader />;
  if (error) return <LoadError onRetry={refresh} />;
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">Community support</span>
          <h1>A little encouragement, together.</h1>
          <p>
            Confirmed contributions help you understand how the community is
            supporting OpenLearn.
          </p>
        </div>
      </div>
      <div className="support-admin-stats">
        <article className="panel">
          <Heart size={22} />
          <span>Confirmed live support</span>
          <strong>{money(data.totalAmount)}</strong>
        </article>
        <article className="panel">
          <CheckCircle2 size={22} />
          <span>Live contributions received</span>
          <strong>{data.totalContributions}</strong>
        </article>
        <article className="panel">
          <Coffee size={22} />
          <span>Payment connection</span>
          <strong>
            {!data.configuration.enabled
              ? "Setup needed"
              : data.configuration.mode === "test"
                ? "Test mode"
                : "Live"}
          </strong>
        </article>
      </div>
      <section className="support-history">
        <div className="section-heading">
          <h2>Recent contributions</h2>
          <span>
            Test transactions are labelled and excluded from live totals.
          </span>
        </div>
        <div className="panel">
          {data.contributions.length ? (
            data.contributions.map((item) => (
              <article key={item.id}>
                <div>
                  <strong>
                    {item.name}
                    {item.mode === "test" && (
                      <span className="support-test-badge">Test</span>
                    )}
                  </strong>
                  <small>
                    {new Date(item.createdAt).toLocaleString()} ·{" "}
                    {item.reference}
                  </small>
                </div>
                <strong>{money(item.amount)}</strong>
                <span className={`support-state support-state-${item.status}`}>
                  {item.status === "paid" ? "Confirmed" : item.status}
                </span>
              </article>
            ))
          ) : (
            <EmptyState icon={Coffee} title="Support will appear here">
              Confirmed payments are recorded after verification with Paystack.
            </EmptyState>
          )}
        </div>
      </section>
    </>
  );
}
