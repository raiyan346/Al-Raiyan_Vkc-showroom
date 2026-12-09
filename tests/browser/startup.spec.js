import {test,expect} from '@playwright/test';
import {browserLogin} from './auth-helper.js';

for(const failure of ['network','unavailable']){
 test(`cached shop opens with browser online during ${failure} failure`,async({page,request})=>{
  await browserLogin(page,request);
  await page.route('**/api/**',route=>failure==='network'?route.abort('failed'):route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Shop temporarily unavailable'})}));
  await page.reload();
  expect(await page.evaluate(()=>navigator.onLine)).toBe(true);
  await expect(page.locator('.home-tile.blue')).toBeVisible();
  await expect(page.locator('.statusbar .disconnected')).toBeVisible();
  await page.locator('.home-tile.blue').click();
  const scanner=page.getByRole('textbox',{name:'Scan barcode or type product name…'});
  await scanner.fill('ARDEMO000003');
  await scanner.press('Enter');
  await page.getByRole('button',{name:'GENERATE BILL'}).click();
  await expect(page.getByText('Saved on this device; awaiting server sync')).toBeVisible();
  await expect(page.locator('.statusbar')).toContainText('1 bills pending');
  await page.reload();
  await expect(page.locator('.home-tile.blue')).toBeVisible();
  await expect(page.locator('.statusbar')).toContainText('1 bills pending');
 });
}

test('expired cached sessions stay locked during a server outage',async({page,request})=>{
 await browserLogin(page,request);
 await page.evaluate(()=>{
  const profile=JSON.parse(localStorage.getItem('pos-profile'));
  profile.expiresAt='2000-01-01T00:00:00.000Z';
  localStorage.setItem('pos-profile',JSON.stringify(profile));
 });
 await page.route('**/api/**',route=>route.abort('failed'));
 await page.reload();
 await expect(page.getByRole('button',{name:'Try again',exact:true})).toBeVisible();
 await expect(page.locator('.home-tile')).toHaveCount(0);
});

test('startup recovers automatically when the server returns',async({page})=>{
 await page.clock.install();
 let reachable=false;
 await page.route('**/api/auth/session',route=>reachable?route.fulfill({contentType:'application/json',body:JSON.stringify({authenticated:false,demoMode:false})}):route.abort('failed'));
 await page.goto('/');
 await expect(page.getByRole('button',{name:'Try again',exact:true})).toBeVisible();
 reachable=true;
 await page.clock.fastForward(10000);
 await expect(page.locator('input[name="username"]')).toBeVisible();
});

test('a server-rejected session never falls back to cached access',async({page,request})=>{
 await browserLogin(page,request);
 await page.route('**/api/auth/session',route=>route.fulfill({status:401,contentType:'application/json',body:JSON.stringify({error:'Please sign in again'})}));
 await page.reload();
 await expect(page.getByRole('button',{name:'Try again',exact:true})).toBeVisible();
 await expect(page.locator('.home-tile')).toHaveCount(0);
});
