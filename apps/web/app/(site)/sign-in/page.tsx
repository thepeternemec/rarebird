import { redirect } from "next/navigation";
import { PublicPage, PageEyebrow } from "@/components/site/public-page";
import { SignInForm } from "@/components/auth/auth-forms";
import { availableProviders } from "@/lib/auth/providers";
import { verifiedUser } from "@/lib/auth/server";
import { safeAuthNext } from "@/lib/auth/policy";
import "@/components/auth/auth.css";
export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in to Rarebird", robots: { index: false, follow: false } };
export default async function SignIn({ searchParams }: { searchParams: Promise<{ next?: string; error?: string; signed_out?: string }> }) {
  const params = await searchParams;
  const next = safeAuthNext(params.next);
  const { user } = await verifiedUser();
  if (user) redirect(next);
  const providers = await availableProviders();
  const ready = providers.some(provider => provider.enabled);
  return <PublicPage active="/sign-in" className="rb-auth-page"><div className="rb-auth-layout">
    <div className="rb-auth-intro"><PageEyebrow>Your Rarebird account</PageEyebrow><h1>A closer look<br />at what’s next.</h1><p>Keep your account and agent access together. The market workspace is always open to explore.</p><a href="/app">Explore the market →</a></div>
    <section className="rb-auth-card" aria-labelledby="sign-in-title"><h2 id="sign-in-title">Welcome to Rarebird</h2><p>{ready ? "Sign in or create an account with a service you trust." : "Sign-in is being connected. You can explore Rarebird while we finish setting it up."}</p>
      {params.error && <p className="rb-auth-message" role="alert">We couldn’t complete sign-in. Please start again using one of the options below.</p>}
      {params.signed_out === "1" && <p role="status">You’re signed out.</p>}
      <SignInForm providers={providers} next={next} />
      <p className="rb-auth-note">Your provider handles sign-in. Rarebird never sees your password. <a href="/legal/privacy">Privacy policy</a></p>
    </section>
  </div></PublicPage>;
}
