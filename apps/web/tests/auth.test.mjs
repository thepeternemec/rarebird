import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";
import { NextRequest, NextResponse } from "next/server.js";
const require = createRequire(import.meta.url);
function compile(path, stubs = {}) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const module = { exports: {} };
  new Function("require", "module", "exports", outputText)(id => Object.hasOwn(stubs, id) ? stubs[id] : require(id), module, module.exports);
  return module.exports;
}
const policy = compile("../lib/auth/policy.ts");
const config = { url: "https://example.supabase.co", key: "sb_publishable_test" };
const origin = "https://www.rarebird.network";
const user = { id: "00000000-0000-4000-8000-000000000001", email: "verified@example.invalid" };
const nextStubs = { "next/server": { NextResponse }, "server-only": {} };
function jar(initial = []) {
  const values = new Map(initial.map(cookie => [cookie.name, cookie]));
  return { getAll: () => [...values.values()], get: name => values.get(name), set: (name, value, options) => values.set(name, { name, value, ...options }) };
}
function actionFixture(options = {}) {
  const calls = [];
  const cookies = jar();
  const client = { auth: {
    signInWithOAuth: async input => { calls.push(["oauth", input]); return { data: { url: config.url + "/auth/v1/authorize?provider=" + input.provider }, error: null }; },
    signOut: async input => { calls.push(["signOut", input]); return { error: null }; },
  } };
  const actions = compile("../lib/auth/actions.ts", {
    "../../../../deployment-mode.json": { default: { authEnabled: options.authEnabled !== false } },
    "next/headers": { cookies: async () => cookies, headers: async () => new Headers({ origin: options.origin ?? origin }) },
    "next/navigation": { redirect: url => { throw new Error("redirect:" + url); } },
    "next/cache": { revalidatePath: path => calls.push(["revalidate", path]) },
    "@rarebird/db": {
      db: () => "server_database",
      findOrCreateSupabaseAccount: async (sql, identity) => { calls.push(["account", identity]); return { accountId: "server-account" }; },
      issueKeyForAccount: async (sql, id) => { calls.push(["key", id]); return "ng_once_only"; },
    },
    "./policy": { ...policy, authOrigin: () => origin },
    "./config": { authConfig: () => config },
    "./providers": { availableProviders: async () => [{ id: "google", enabled: options.enabled !== false }, { id: "x", enabled: true }, { id: "apple", enabled: true }] },
    "./server": { authClient: async () => client, verifiedUser: async () => ({ status: options.verified === false ? "signed_out" : "signed_in", user: options.verified === false ? null : user }) },
  });
  return { actions, calls, cookies, client };
}
test("the public relaunch keeps dormant OAuth disabled before provider work", async () => {
  const { actions, calls } = actionFixture({ authEnabled: false });
  assert.match((await actions.beginSignIn({}, form({ provider: "google" }))).error, /without an account/);
  assert.deepEqual(calls, []);
});
const form = fields => { const data = new FormData(); for (const [k,v] of Object.entries(fields)) data.set(k,v); return data; };

test("return paths and provider choices cannot become open redirects or arbitrary providers", () => {
  for (const value of ["//evil.test", "https://evil.test", "/\\evil.test", "/account?next=https://evil.test", "/account\n", "/%2fevil.test", null, ["/app"]]) assert.equal(policy.safeAuthNext(value), "/account");
  for (const value of ["/app", "/app/crypto", "/account"]) assert.equal(policy.safeAuthNext(value), value);
  assert.equal(policy.authProvider("twitter"), null);
  assert.equal(policy.authProvider("github"), null);
  assert.equal(policy.authProvider("x"), "x");
});
test("social sign-in uses fixed callback, PKCE client and bounded return cookie", async () => {
  for (const provider of ["google", "apple", "x"]) {
    const { actions, calls, cookies } = actionFixture();
    await assert.rejects(actions.beginSignIn({}, form({ provider, next: "/app/crypto" })), /redirect:https:\/\/example.supabase.co\/auth\/v1\/authorize/);
    assert.deepEqual(calls[0], ["oauth", { provider, options: { redirectTo: origin + "/auth/callback", skipBrowserRedirect: true } }]);
    const next = cookies.get("rb-auth-next");
    assert.equal(next.value, "/app/crypto"); assert.equal(next.httpOnly, true); assert.equal(next.sameSite,"lax"); assert.equal(next.maxAge,600);
  }
});
test("disabled providers and cross-origin sign-in fail before making OAuth requests", async () => {
  for (const options of [{ enabled:false }, { origin:"https://evil.test" }]) {
    const { actions,calls } = actionFixture(options);
    const result = await actions.beginSignIn({},form({provider:"google"}));
    assert.ok(result.error); assert.deepEqual(calls,[]);
  }
});
test("key issuance stays disabled and forged paid/account fields cannot create database work", async () => {
  const { actions, calls } = actionFixture();
  const result = await actions.createAccountKey({}, form({confirm:"replace-key",accountId:"victim",role:"admin"}));
  assert.ok(result.error.includes("not enabled")); assert.equal(result.secret, undefined); assert.deepEqual(calls, []);
});
test("sign-out targets only the current Supabase session and clears private account rendering", async () => {
  const {actions,calls} = actionFixture();
  await assert.rejects(actions.signOut({},new FormData()),/redirect:\/sign-in\?signed_out=1/);
  assert.deepEqual(calls,[["signOut",{scope:"local"}],["revalidate","/account"]]);
});
function callbackFixture(options = {}) {
  const calls = [], cookies = jar([{name:"rb-auth-next",value:options.next ?? "/app/crypto"}]);
  const route = compile("../app/auth/callback/route.ts", {
    ...nextStubs,
    "next/headers": { cookies: async () => cookies },
    "@/lib/auth/policy": { ...policy, authOrigin: () => origin },
    "@/lib/auth/server": { authClient: async () => ({ auth: {
      exchangeCodeForSession: async code => { calls.push(["exchange",code]); return { error: options.exchangeError ? {message:"secret error"} : null, data:{user:{id:"untrusted-session-user"}} }; },
      getUser: async () => { calls.push(["verify"]); return { data:{user: options.anonymous ? {...user,is_anonymous:true} : user},error:options.revoked ? {message:"revoked"}:null }; },
    } }) },
    "@rarebird/db": { db:()=>"server_database",findOrCreateSupabaseAccount:async(sql,identity)=>{calls.push(["account",identity]);} },
  });
  return { route,calls,cookies };
}
test("callback exchanges and remotely verifies without a SQL profile write",async()=>{
  const {route,calls,cookies}=callbackFixture();
  const response=await route.GET(new Request(origin+"/auth/callback?code=once&next=https://evil.test"));
  assert.equal(response.status,303);assert.equal(response.headers.get("location"),origin+"/app/crypto");
  assert.deepEqual(calls,[["exchange","once"],["verify"]]);
  assert.equal(cookies.get("rb-auth-next").maxAge,0);
  assert.match(response.headers.get("cache-control"),/private, no-store/);
  assert.equal(response.headers.get("referrer-policy"),"no-referrer");
});
test("cancelled, missing, replayed, revoked and anonymous callbacks cannot provision accounts",async()=>{
  for (const [options,url] of [[{},origin+"/auth/callback?error=denied&error_description=private"],[{},origin+"/auth/callback"],[{},"https://evil.test/auth/callback?code=once"],[{exchangeError:true},origin+"/auth/callback?code=replayed"],[{revoked:true},origin+"/auth/callback?code=once"],[{anonymous:true},origin+"/auth/callback?code=once"]]) {
    const {route,calls}=callbackFixture(options);const response=await route.GET(new Request(url));
    assert.equal(response.headers.get("location"),origin+"/sign-in?error=callback");
    assert.ok(!calls.some(call=>call[0]==="account"));
    assert.match(response.headers.get("cache-control"),/no-store/);
    assert.ok(!response.headers.get("location").includes("private"));
  }
});
test("provider availability accepts only boolean enabled values and fails closed",async()=>{
  const previous=global.fetch;
  try {
    const module=compile("../lib/auth/providers.ts",{"server-only":{},"./config":{authConfig:()=>config},"./policy":policy});
    global.fetch=async(url,options)=>{
      assert.equal(url,config.url+"/auth/v1/settings");assert.equal(options.cache,"no-store");assert.deepEqual(options.headers,{apikey:config.key});
      return Response.json({external:{google:true,apple:"true",x:false,twitter:true}});
    };
    assert.deepEqual((await module.availableProviders()).map(p=>p.enabled),[true,false,false]);
    global.fetch=async()=>{throw new Error("private network error");};
    assert.deepEqual((await module.availableProviders()).map(p=>p.enabled),[false,false,false]);
  } finally {global.fetch=previous;}
});
test("middleware forwards refreshed cookies to this request and never caches another user's session",async()=>{
  let configs=[];
  const {middleware}=compile("../middleware.ts",{
    "../../deployment-mode.json": { default: { landingOnly: false, authEnabled: true } },
    ...nextStubs,"./lib/auth/config":{authConfig:()=>config},"./lib/auth/policy":policy,
    "@supabase/ssr":{createServerClient:(url,key,options)=>{
      configs.push(options);
      return {auth:{getClaims:async()=>options.cookies.setAll([{name:"sb-example-auth-token",value:"refreshed",options:{httpOnly:true,path:"/"}}],{"Cache-Control":"private, no-store"})}};
    }},
  });
  const request=new NextRequest(origin+"/account",{headers:{cookie:"sb-example-auth-token=old"}});
  const response=await middleware(request);
  assert.equal(request.cookies.get("sb-example-auth-token").value,"refreshed");
  assert.equal(response.cookies.get("sb-example-auth-token").value,"refreshed");
  assert.equal(response.cookies.get("sb-example-auth-token").httpOnly,true);
  assert.match(response.headers.get("cache-control"),/private, no-store/);
  assert.equal(response.headers.get("vercel-cdn-cache-control"),"no-store");
  await middleware(new NextRequest(origin+"/account",{headers:{cookie:"sb-example-auth-token=other"}}));
  assert.notEqual(configs[0],configs[1],"no shared client/cookie jar across requests");
  await middleware(new NextRequest(origin+"/sign-in"));
  assert.equal(configs.length,2,"signed-out visitors do not trigger token refresh");
});
test("session navigation returns only a private sign-in bit, never profile or tokens",async()=>{
  const {GET}=compile("../app/auth/session/route.ts",{...nextStubs,"@/lib/auth/policy":policy,"@/lib/auth/server":{verifiedUser:async()=>({user:{...user,access_token:"never-serialize"},status:"signed_in"})}});
  const response=await GET();assert.deepEqual(await response.json(),{signedIn:true});
  assert.match(response.headers.get("cache-control"),/private, no-store/);
});
test("user verification rejects local session claims, anonymous users and backend failures",async()=>{
  let input, local;
  const cookies=jar();
  const module=compile("../lib/auth/server.ts",{"server-only":{},"./config":{authConfig:()=>config},"next/headers":{cookies:async()=>cookies},"@supabase/ssr":{createServerClient:(url,key,options)=>{
    assert.equal(key,config.key);input=options;
    return {auth:{getUser:async()=>local,getSession:()=>{throw new Error("must never trust getSession");}}};
  }}});
  local={data:{user},error:null};assert.equal((await module.verifiedUser()).user.id,user.id);
  assert.equal(input.cookieOptions.httpOnly,true);
  local={data:{user:{...user,is_anonymous:true}},error:null};assert.equal((await module.verifiedUser()).status,"signed_out");
  local={data:{user},error:{status:401}};assert.equal((await module.verifiedUser()).user,null);
  local={data:{user:null},error:{status:503}};assert.equal((await module.verifiedUser()).status,"unavailable");
});
test("missing public auth key never falls back to service-role credentials",()=>{
  const names=["SUPABASE_URL","NEXT_PUBLIC_SUPABASE_URL","NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY","SUPABASE_PUBLISHABLE_KEY","NEXT_PUBLIC_SUPABASE_ANON_KEY","SUPABASE_SECRET_KEY","SUPABASE_SERVICE_ROLE_KEY"];
  const previous=Object.fromEntries(names.map(name=>[name,process.env[name]]));
  try {
    names.forEach(name=>delete process.env[name]);process.env.SUPABASE_URL=config.url;process.env.SUPABASE_SECRET_KEY="server-secret";process.env.SUPABASE_SERVICE_ROLE_KEY="server-secret";
    const {authConfig}=compile("../lib/auth/config.ts",{"server-only":{}});
    assert.equal(authConfig(),null);
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=config.key;
    assert.deepEqual(authConfig(),config);
  } finally {for(const [name,value]of Object.entries(previous))if(value===undefined)delete process.env[name];else process.env[name]=value;}
});
