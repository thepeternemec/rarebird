import { test, expect, AAPL } from "./fixtures";
import { typeSafeRecord } from "./typesafe-fixtures";
import { expectNoHorizontalOverflow } from "./assertions";
const envelope = (records: ReturnType<typeof typeSafeRecord>[], before: string | null = null) => ({ status: "ready", generated_at:"2026-11-30T15:00:00Z",records,pagination:{has_more:!!before,next_before:before},limitations:[] });
test("all TypeSafe data stays in the stock window, including rejected mappings, every comparison and original JSON",async ({page,api})=>{
  const record=typeSafeRecord();
  await page.route('**/api/v2/typesafe-data?**',route=>route.fulfill({json:envelope([record])}));
  await page.goto(`/app/stocks?beat=${AAPL.beat_id}`);
  await page.getByRole('button',{name:'Load stored AI activity'}).click();
  const trace=page.getByRole('complementary',{name:'Complete TypeSafe input and output'});
  await expect(trace).toContainText('Identity: 1.0%'); await expect(trace).toContainText('Relevance: 2.0%');
  await expect(trace).toContainText('Same development: 0.0%'); await expect(trace).toContainText('Duplicate: 99.0%');
  await expect(trace.getByLabel('TypeSafe input JSON')).toContainText('Does the report refer to the company?');
  await expect(trace.getByLabel('TypeSafe input JSON')).toContainText('2026-11-26');
  await expect(trace.getByLabel('TypeSafe output JSON')).toContainText('"noul": 0.99');
  await expect(trace.getByLabel('TypeSafe request metadata')).toContainText('exact-provider-request');
  await expect(trace).toContainText('1234 / 56');
  await expectNoHorizontalOverflow(page); expect(api.evaluations).toBe(0);
  if(page.viewportSize()!.width > 1000) {
    await page.setViewportSize({width:1440,height:800});
    const metadata=await trace.getByLabel('TypeSafe request metadata').boundingBox();
    const panel=await trace.boundingBox();
    expect(metadata!.y+metadata!.height).toBeLessThanOrEqual(panel!.y+panel!.height);
  }
  await trace.evaluate(element=>element.scrollTop=0);
  await page.screenshot({path:test.info().outputPath('typesafe-full-data.png'),fullPage:true});
  await page.locator('.tw-headline').first().click();
  await expect(page.getByRole('complementary',{name:'Complete TypeSafe input and output'})).toHaveCount(0);
  await page.locator('.td-request').first().click(); await expect(trace).toBeVisible();
});
test("empty asset coverage clearly labels the global engine and preserves historical payload gaps",async ({page,api})=>{
  const record=typeSafeRecord(); record.capture='legacy';record.input=null;record.output=null;record.asset_ids=['b_06c91290de1c'];
  await page.route('**/api/v2/typesafe-data?**',route=>route.fulfill({json:envelope(new URL(route.request().url()).searchParams.has('beat_id')?[]:[record])}));
  await page.goto(`/app/stocks?beat=${AAPL.beat_id}`);
  await page.getByRole('button',{name:'Load stored AI activity'}).click();
  await expect(page.getByLabel('TypeSafe data scope')).toHaveValue('all');
  await expect(page.locator('.td-scope')).toContainText('each call names its own candidate assets');
  const trace=page.locator('.td-trace'); await expect(trace).toContainText('The original request JSON was not saved');
  await expect(trace.getByLabel('TypeSafe input JSON')).toContainText('"original_request": "not_recorded"');
  await expect(trace).toContainText('Identity: 1.0%'); await expect(trace).toContainText('Duplicate: 99.0%');
  expect(api.evaluations).toBe(0);
});
test("older calls, pending and failed attempts remain inspectable without invented answers",async ({page,api})=>{
  const first=typeSafeRecord(); const failed=typeSafeRecord('a_00000000-0000-4000-8000-000000000002');
  failed.status='failed'; failed.output=null;failed.stored_judgments=[];failed.failure_code='typesafe_invalid_response';failed.model=null;failed.input_tokens=null;failed.output_tokens=null;
  const pending={...failed,id:'a_00000000-0000-4000-8000-000000000003',status:'pending' as const,failure_code:null,completed_at:null};
  await page.route('**/api/v2/typesafe-data?**',route=>route.fulfill({json:new URL(route.request().url()).searchParams.has('before')?envelope([failed,pending]):envelope([first],'older-fixture')}));
  await page.goto(`/app/stocks?beat=${AAPL.beat_id}`);
  await page.getByRole('button',{name:'Load stored AI activity'}).click(); await page.getByRole('button',{name:'Older calls',exact:true}).click();
  await expect(page.locator('.td-trace')).toContainText('typesafe_invalid_response');
  await expect(page.locator('.td-trace')).toContainText('No validated answer was recorded');
  await expect(page.locator('.td-trace')).not.toContainText('0.0%');
  await page.getByRole('button',{name:'Next TypeSafe calls'}).click();
  await page.locator('.td-request').filter({hasText:'pending'}).click();
  await expect(page.locator('.td-trace')).toContainText('pending'); await expect(page.locator('.td-trace')).toContainText('Not recorded');
  expect(api.reads.filter(r=>r.path.includes('typesafe-data')).length).toBe(0); // requests handled by this test's local override
  expect(api.evaluations).toBe(0);
});
