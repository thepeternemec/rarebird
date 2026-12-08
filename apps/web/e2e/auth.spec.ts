import { test, expect } from "./fixtures";
import { expectNoHorizontalOverflow, expectReadable } from "./assertions";

test("social sign-in is readable and unavailable providers fail closed",async({page})=>{
  const errors:string[]=[];page.on("pageerror",error=>errors.push(error.message));
  const response=await page.goto("/sign-in?next=https://evil.example");
  expect(response?.status()).toBe(200);
  expect(response?.headers()["cache-control"]).toContain("no-store");
  expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
  await expect(page.getByRole("heading",{name:"Welcome to Rarebird"})).toBeVisible();
  // The CI/local build has no connected providers; it must not fake a working login.
  for(const name of ["Google","Apple","X"]){
    const button=page.getByRole("button",{name:`Continue with ${name} Soon`,exact:true});
    await expect(button).toBeVisible();await expect(button).toBeDisabled();
  }
  await expect(page.locator('input[name="next"]')).toHaveValue("/account");
  await expect(page.getByRole("link",{name:"Privacy policy",exact:true})).toHaveAttribute("href","/legal/privacy");
  await expectReadable(page.getByRole("heading",{name:"Welcome to Rarebird"}));
  await expectNoHorizontalOverflow(page);expect(errors).toEqual([]);
});
test("untrusted callbacks show a useful generic error and expose no supplied secret",async({page})=>{
  await page.goto("/auth/callback?error=denied&error_description=private-value&code=private-code&next=//evil.example");
  await expect(page).toHaveURL(/\/sign-in\?error=callback$/);
  await expect(page.locator("main").getByRole("alert")).toHaveText(/couldn’t complete sign-in/);
  await expect(page.locator("body")).not.toContainText("private-value");
  await expect(page.locator("body")).not.toContainText("private-code");
  await expectNoHorizontalOverflow(page);
});
test("account entry is reachable on desktop and mobile while public feeds remain open",async({page})=>{
  await page.goto("/app/stocks");
  await expect(page.getByRole("navigation",{name:"Rarebird workspace",exact:true})).toBeVisible();
  if(page.viewportSize()!.width<=760){
    await page.getByRole("button",{name:"Open navigation menu",exact:true}).click();
    await page.getByRole("link",{name:/Your account/}).click();
  }else await page.locator(".rb-account-nav").click();
  // No Supabase credentials in CI: a helpful unavailable account screen is honest.
  await expect(page).toHaveURL(/\/(account|sign-in)/);
  await expectNoHorizontalOverflow(page);
  const session=await page.request.get("/auth/session");
  expect(session.headers()["cache-control"]).toContain("no-store");
  expect(await session.json()).toEqual({signedIn:false});
});
