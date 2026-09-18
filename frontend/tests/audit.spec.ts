import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const article = (title = 'Ottawa opens a new library', id = 1) => ({id, title, summary: 'Residents can visit the new library. It opens on Monday.', source: 'CBC', link: `https://example.com/story/${id}`, category: 'Canada', topic_category: 'Canada', published: '2026-09-10T12:00:00Z', image_url: ''});
async function setup(page: any) {
  await page.route('http://localhost:8000/**', async (route: any) => {
    if (route.request().url().includes('/daily-brief')) return route.fulfill({json: {brief_date: '2026-09-10', stories: []}});
    return route.fulfill({json: {articles: [article()]}, headers: {'X-Total-Count': '1'}});
  });
  await page.goto('/');
  await expect(page.getByRole('heading', {name: 'Ottawa opens a new library'})).toBeVisible();
}

test('dialog moves focus, traps Tab, and restores focus', async ({page}) => {
  await setup(page);
  const trigger = page.getByRole('button').filter({has: page.getByRole('heading', {name: 'Ottawa opens a new library'})});
  await trigger.focus(); await trigger.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
  for(let i=0;i<8;i++) {await page.keyboard.press('Tab'); expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);}
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
});

test('new search wins over an older slow response', async ({page}) => {
  await setup(page);
  await page.route('http://localhost:8000/news?**', async route => {
    const q = new URL(route.request().url()).searchParams.get('q');
    if(q === 'old') await new Promise(r => setTimeout(r, 1800));
    await route.fulfill({json: {articles: [article(q === 'old' ? 'Old result' : 'New result', q === 'old' ? 2 : 3)]}, headers: {'X-Total-Count':'1'}}).catch(()=>{});
  });
  const search = page.getByPlaceholder(/Search/i).first();
  await search.fill('old'); await page.waitForRequest(r => new URL(r.url()).searchParams.get('q')==='old');
  await search.fill('new');
  await expect(page.getByRole('heading',{name:'New result'})).toBeVisible();
  await page.waitForTimeout(2200);
  await expect(page.getByRole('heading',{name:'New result'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Old result'})).toHaveCount(0);
});

test('saved stories remain accessible when API is down', async ({page}) => {
  await setup(page);
  await page.getByRole('button',{name:'Save story',exact:true}).click();
  await page.route('http://localhost:8000/news?**', route => route.fulfill({status:503,body:'offline'}));
  await page.getByPlaceholder(/Search/i).first().fill('offline');
  await expect(page.getByText('Failed to load news (503)')).toBeVisible();
  await page.getByRole('button',{name:'Saved',exact:true}).filter({visible:true}).click();
  await expect(page.getByRole('heading',{name:'Ottawa opens a new library'})).toBeVisible();
});

for (const width of [375, 1440]) test(`layout and accessibility at ${width}px`, async ({page}, testInfo) => {
  await page.setViewportSize({width,height:900});
  await setup(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const scan = await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
  expect(scan.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.target)}))).toEqual([]);
  await page.screenshot({path:testInfo.outputPath(`ui-${width}.png`),fullPage:true});
});
