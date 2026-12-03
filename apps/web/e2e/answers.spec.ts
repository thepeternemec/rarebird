import { test, expect } from './fixtures';
import { expectNoHorizontalOverflow, expectReadable } from './assertions';
const prose="Apple's latest reporting points to stronger demand, which could support its sales outlook. The available information does not establish how much of that optimism is already reflected in the share price.";
function answer(question:string){return {version:'question-research-v1',question,generated_at:'2026-11-30T15:00:00Z',status:'partial',method:'reasoned',context:'fundamentals',message:null,generation_error:null,
 answer:{answer:prose,reasoning:[{kind:'interpretation',claim:'Stronger reported demand could support sales, while its effect on the share price remains uncertain.',evidence_ids:['a']}],unknowns:['Whether demand exceeds earlier expectations.'],next_checks:['Check the next company update.']},
 assets:[{beat_id:'b_apple',label:'Apple',ticker:'AAPL',asset:'equity',news_status:'fresh',market_status:'unavailable',reports_scanned:2,coverage_truncated:false,limitations:[]}],candidates:[],
 evidence:[{id:'a',beat_id:'b_apple',kind:'report',text:'Apple reports stronger demand',source:'TEST ONLY issuer',url:'https://example.test/apple',observed_at:'2026-11-30T14:00:00Z',freshness:'fresh'}],limitations:['TEST ONLY partial price coverage'],flow:[{step:'Resolve assets',status:'complete'}]};}

test('in-app answers use prose; showing evidence is explicit and makes no additional request',async({page,api},info)=>{
 let calls=0;await page.route('**/api/v2/research',async route=>{calls++;await route.fulfill({contentType:'application/json',body:JSON.stringify(answer(route.request().postDataJSON().question))});});
 await page.goto('/app/stocks?beat=b_7d5acdda6186');const box=page.getByRole('region',{name:'Ask Rarebird',exact:true});
 expect(calls).toBe(0);await box.getByRole('textbox').fill('What matters for Apple?');await box.getByRole('button',{name:'Ask Rarebird',exact:true}).click();
 await expect(box.locator('.research-question-answer')).toHaveText(prose);await expectReadable(box.locator('.research-question-answer'));
 await expect(box.getByRole('region',{name:'Supporting evidence'})).toHaveCount(0);await expect(box).not.toContainText('TEST ONLY issuer');await expect(box).not.toContainText('Resolve assets');
 await box.getByRole('button',{name:'Show evidence',exact:true}).click();await expect(box.getByRole('region',{name:'Supporting evidence'})).toContainText('TEST ONLY issuer');expect(calls).toBe(1);
 await box.getByRole('button',{name:'Hide evidence',exact:true}).click();await expect(box.getByRole('region',{name:'Supporting evidence'})).toHaveCount(0);
 await box.getByRole('textbox').fill('show sources');await box.getByRole('button',{name:'Ask Rarebird',exact:true}).click();await expect(box.getByRole('region',{name:'Supporting evidence'})).toBeVisible();expect(calls).toBe(1);
 await expectNoHorizontalOverflow(page);expect(api.blockedWrites).toEqual([]);await box.screenshot({path:info.outputPath('plain-language-answer.png')});
});
test('public landing and research guide keep chat inside the app',async({page,api})=>{
 let calls=0;await page.route('**/api/v2/research',async route=>{calls++;await route.fulfill({contentType:'application/json',body:JSON.stringify(answer('Unexpected public research request'))});});
 for(const path of ['/', '/docs/try']){
  await page.goto(path);await expect(page.getByRole('region',{name:'Ask Rarebird',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'Ask Rarebird',exact:true})).toHaveCount(0);await expect(page.locator('.research-question textarea')).toHaveCount(0);
 }
 await page.getByRole('link',{name:'Ask about crypto',exact:true}).click();await expect(page).toHaveURL(/\/app\/crypto#ask-rarebird$/);await expect(page.getByRole('region',{name:'Ask Rarebird',exact:true})).toBeVisible();expect(calls).toBe(0);expect(api.blockedWrites).toEqual([]);
});
test('workspace question box preserves selected scope and clears the old answer when the asset changes',async({page,api})=>{
 let sent:any;await page.route('**/api/v2/research',async route=>{sent=route.request().postDataJSON();await route.fulfill({contentType:'application/json',body:JSON.stringify(answer(sent.question))});});
 await page.goto('/app/stocks?beat=b_bb964843350e');const box=page.getByRole('region',{name:'Ask Rarebird',exact:true});await box.getByRole('textbox').fill('What are the main risks?');await box.getByRole('button',{name:'Ask Rarebird',exact:true}).click();await expect(box.locator('.research-question-answer')).toHaveText(prose);expect(sent.beat_ids).toEqual(['b_bb964843350e']);
 await page.goto('/app/crypto?coin=bitcoin');await expect(page.locator('.research-question-answer')).toHaveCount(0);await expectNoHorizontalOverflow(page);expect(api.blockedWrites).toEqual([]);
});
test('an unavailable answer gives a readable message and permits retry',async({page})=>{
 await page.route('**/api/v2/research',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{code:'unavailable'}})}));
 await page.goto('/app/crypto?coin=bitcoin');const box=page.getByRole('region',{name:'Ask Rarebird',exact:true});await box.getByRole('textbox').fill('Why is Bitcoin moving?');await box.getByRole('button',{name:'Ask Rarebird',exact:true}).click();await expect(box).toContainText('Research is unavailable right now');await expect(box.locator('.research-question-answer')).toHaveCount(0);await expect(box.getByRole('button',{name:'Ask Rarebird',exact:true})).toBeEnabled();
});
