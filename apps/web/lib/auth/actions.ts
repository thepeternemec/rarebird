"use server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, findOrCreateSupabaseAccount, issueKeyForAccount } from "@rarebird/db";
import { authClient, verifiedUser } from "./server";
import { availableProviders } from "./providers";
import { authOrigin, authProvider, safeAuthNext } from "./policy";
import { authConfig } from "./config";

export type AuthActionState = { error?: string; secret?: string };
export async function beginSignIn(_state: AuthActionState, form: FormData): Promise<AuthActionState> {
  const provider = authProvider(form.get("provider"));
  if (!provider) return { error: "Choose Google, Apple or X to continue." };
  const origin = authOrigin();
  // Preview and alternate hosts must not lose the PKCE cookie at another host.
  if ((await headers()).get("origin") !== origin) return { error: "Open Rarebird on its main website to sign in." };
  if (!(await availableProviders()).some(item => item.id === provider && item.enabled))
    return { error: "This sign-in option is not available yet. Please try another option." };
  let destination: string;
  try {
    const client = await authClient();
    const config = authConfig();
    if (!client || !config) return { error: "Sign-in is temporarily unavailable. Please try again later." };
    const { data, error } = await client.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${origin}/auth/callback`, skipBrowserRedirect: true },
    });
    if (error || !data.url) return { error: "We couldn’t start sign-in. Please try again." };
    const url = new URL(data.url);
    if (url.origin !== config.url || url.pathname !== "/auth/v1/authorize") throw new Error("unexpected_auth_redirect");
    (await cookies()).set("rb-auth-next", safeAuthNext(form.get("next")), {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/auth/callback", maxAge: 600,
    });
    destination = url.href;
  } catch { return { error: "We couldn’t start sign-in. Please try again." }; }
  redirect(destination);
}
export async function signOut(_state: AuthActionState, _form: FormData): Promise<AuthActionState> {
  try {
    const client = await authClient();
    if (!client) return { error: "Sign-out is temporarily unavailable. Please try again." };
    const { error } = await client.auth.signOut({ scope: "local" });
    if (error) return { error: "We couldn’t sign you out. Please try again." };
  } catch { return { error: "We couldn’t sign you out. Please try again." }; }
  revalidatePath("/account");
  redirect("/sign-in?signed_out=1");
}
export async function createAccountKey(_state: AuthActionState, form: FormData): Promise<AuthActionState> {
  const { user, status } = await verifiedUser();
  if (!user || status !== "signed_in") return { error: "Please sign in again before creating an API key." };
  // Explicit acknowledgement also prevents accidental key revocation on sign-in.
  if (form.get("confirm") !== "replace-key") return { error: "Confirm that replacing your key disconnects agents using the previous key." };
  try {
    const account = await findOrCreateSupabaseAccount(db(), { id: user.id, email: user.email });
    const secret = await issueKeyForAccount(db(), account.accountId, "Rarebird account");
    revalidatePath("/account");
    return { secret };
  } catch { return { error: "We couldn’t create your key. Please try again later." }; }
}
