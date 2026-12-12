import { redirect } from "next/navigation";
import { PublicPage, PageEyebrow } from "@/components/site/public-page";
import { SignOutForm } from "@/components/auth/auth-forms";
import { verifiedUser } from "@/lib/auth/server";
import "@/components/auth/auth.css";
export const dynamic = "force-dynamic";
export const metadata = { title: "Your Rarebird account", robots: { index: false, follow: false } };
export default async function Account() {
  const { user, status } = await verifiedUser();
  if (!user && status === "signed_out") redirect("/sign-in?next=%2Faccount");
  return <PublicPage active="/account" className="rb-auth-page"><div className="rb-account-layout">
    <div className="rb-auth-intro"><PageEyebrow>Your account</PageEyebrow><h1>Welcome back.</h1><p>Your Rarebird account.</p></div>
    <section className="rb-auth-card"><h2>{user ? "Account details" : "Account temporarily unavailable"}</h2>
      {user ? <><dl className="rb-account-meta"><div><dt>Email</dt><dd>{user.email ?? "Not shared by your sign-in provider"}</dd></div></dl><SignOutForm /></> : <p>Please try again later.</p>}
      <p>Public agent reads use saved evidence without an API key. Billing and account keys are not enabled in this version.</p>
    </section>
  </div></PublicPage>;
}
