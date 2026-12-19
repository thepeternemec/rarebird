import { test, expect } from "./fixtures";
import { expectNoHorizontalOverflow } from "./assertions";

const tools=["rarebird_search","rarebird_attention","rarebird_asset","rarebird_feed","rarebird_research"];
test("the API reference and quickstart expose five readable core capabilities", async ({page})=>{
  for(const path of ["/docs/connect","/docs/quickstart"]){
    await page.goto(path);
    const table=page.locator("table").first();
    await expect(table.locator("tbody tr")).toHaveCount(5);
    for(const tool of tools) await expect(table.getByText(tool,{exact:true})).toHaveCount(1);
    await expect(table).not.toContainText("rarebird_news");
    await expectNoHorizontalOverflow(page);
  }
  await page.goto("/docs/connect#jev-predictions");
  await expect(page.locator("#jev-predictions")).toBeVisible();
});
test("landing links to agent setup and the mounted API serves five capabilities", async ({page,request})=>{
  await page.goto("/");
  const connect=page.locator("#connect-agent");
  await expect(connect).toHaveAttribute("href", "/docs/quickstart");
  await expect(page.locator("footer.rb-site-footer a[href='/docs/connect']")).toHaveText("API & MCP reference");
  await expectNoHorizontalOverflow(page);
  const root=await request.get("/api");
  expect(root.status()).toBe(200);expect((await root.json()).operations).toHaveLength(5);
  const search=await request.get("/api/v3/search?query=AAPL");
  expect(search.status()).toBe(200);expect((await search.json()).items[0].ticker).toBe("AAPL");
});
