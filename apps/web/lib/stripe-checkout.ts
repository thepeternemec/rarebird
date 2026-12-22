/** Evaluated at build time on the static pricing page. No browser SDK or payment requests. */
export function stripeCheckoutUrl(
  enabled = process.env.RAREBIRD_STRIPE_CHECKOUT_ENABLED,
  url = process.env.STRIPE_UNLIMITED_PAYMENT_LINK,
  now = Date.now(),
): string | null {
  if (enabled !== "true" || !url || !(now >= Date.UTC(2027, 0, 1))) return null;
  return /^https:\/\/buy\.stripe\.com\/[a-zA-Z0-9]+$/.test(url) ? url : null;
}
