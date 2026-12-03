import {test,expect} from './fixtures';
import {spotlightFixture} from './spotlight-fixtures';
import {expectNoHorizontalOverflow} from './assertions';
test('gainers and losers show measured windows and daily context without requiring scored news',async({page,api})=>{
 await page.goto('/app/stocks');const panel=page.getByRole('region',{name:'Market spotlight'});
 await expect(panel.getByRole('region',{name:'Gainers spotlight'})).toContainText('+1.50%');
 await expect(panel.getByRole('region',{name:'Losers spotlight'})).toContainText('-1.25%');
 await expect(panel).toContainText('5 min');await expect(panel).toContainText('vs prior close: +2.75%');
 await expect(panel).toContainText('Move without scored reporting');
 await panel.getByRole('link').filter({hasText:'NVDA'}).click();await expect(page).toHaveURL(/beat=b_bb964843350e/);
 expect(api.evaluations).toBe(0);await expectNoHorizontalOverflow(page);
 await page.screenshot({path:test.info().outputPath('market-spotlight.png'),fullPage:true});
});
test('crypto uses an hourly horizon with 24h context; failed reads remove active mover claims',async({page,api})=>{
 await page.goto('/app/crypto');const panel=page.getByRole('region',{name:'Market spotlight'});
 await expect(panel).toContainText('1 hour');await expect(panel).toContainText('24 hours: +2.75%');
 await page.route('**/api/v2/spotlight?**',route=>route.fulfill({status:503,json:{error:'fixture outage'}}));
 await page.getByRole('button',{name:'Refresh',exact:true}).click();
 await expect(panel).toContainText('Refresh unavailable');await expect(panel.locator('.ms-row')).toHaveCount(0);
 expect(api.evaluations).toBe(0);
});
test('expired snapshots cannot show current gainers even if storage returns them',async({page})=>{
 const fixture=spotlightFixture();fixture.valid_until='2026-11-30T14:59:59.000Z';
 await page.route('**/api/v2/spotlight?**',route=>route.fulfill({json:fixture}));
 await page.goto('/app/stocks');const panel=page.getByRole('region',{name:'Market spotlight'});
 await expect(panel).toContainText('No current snapshot');await expect(panel.locator('.ms-row')).toHaveCount(0);
});
