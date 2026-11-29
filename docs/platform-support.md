# Voluntary platform support

The latest requested behavior is a simple **Buy me a coffee** link. The student overview opens `/api/support/coffee` in a new tab. This authenticated backend route validates `BUY_ME_A_COFFEE_URL` and redirects to the provider. Its default destination is `https://buymeacoffee.com/`; opening it never records a payment or changes access. The support page explains that the default opens the provider’s main website until the personal page is supplied.

Students can also open **Support OpenLearn** from the dashboard. Cyiper's verified navigation directs students to `/dashboard/support`; it should describe support as optional and clarify that the default provider homepage is not a personalized contribution page.

Set `BUY_ME_A_COFFEE_URL=https://buymeacoffee.com/your-name` when the owner supplies the actual page. Only HTTPS links on the provider’s exact domain are accepted. Do not set a guessed username. A provider homepage cannot receive an OpenLearn contribution; the default behavior is deliberately a link, as requested.

An optional direct Paystack checkout was implemented during the earlier request for an in-platform custom-amount payment page. It remains inactive without `PAYSTACK_SECRET_KEY`. The current coffee button uses the external link rather than that checkout. No payment credentials were supplied and no actual payment was made.

If direct checkout is enabled later, the existing integration supports a one-time KES amount entered by the student, server-generated references, idempotent initialization, own-origin return URLs, private history, and server verification of amount/currency/payer/reference/test-or-live mode. Signed `charge.success` webhooks call the provider verification API before confirmation. Concurrent callbacks produce one confirmation record and one live receipt job; test-mode transactions do not generate a live receipt. Reversed payments returned by verification are marked reversed. The super-admin report excludes test transactions from live totals. It is not a reconciliation system for an external Buy Me a Coffee page.

Provider secrets remain backend-only. The browser never accepts card details or mobile-money PINs. Optional Paystack webhook URL: `/api/support/webhook`. Review and test merchant configuration before enabling live transactions.

References: [Buy Me a Coffee custom amounts](https://help.buymeacoffee.com/en/articles/9877493-how-do-you-switch-between-the-two-support-widget-layouts), [Paystack payment initialization](https://paystack.com/docs/payments/accept-payments/), [verification](https://paystack.com/docs/payments/verify-payments/), and [webhook signatures](https://paystack.com/docs/payments/webhooks/).
