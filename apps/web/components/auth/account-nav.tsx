"use client";
import { useEffect, useState } from "react";
import "./account-nav.css";
export default function AccountNav() {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/auth/session", { credentials: "same-origin", cache: "no-store", signal: controller.signal })
      .then(async response => { if (response.ok) setSignedIn((await response.json()).signedIn === true); })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  return <a className="rb-account-nav" href={signedIn ? "/account" : "/sign-in"}>{signedIn ? "Account" : "Sign in"}</a>;
}
