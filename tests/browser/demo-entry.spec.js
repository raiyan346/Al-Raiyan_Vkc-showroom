import {test,expect} from '@playwright/test';

test('recruiters enter automatically, reuse their session, and renew after expiry',async({page})=>{
 let authenticated=false,entries=0;
 const csrf='a'.repeat(64);
 const access=()=>({authenticated,demoMode:true,csrfToken:csrf,...(authenticated?{user:{id:'demo-visitor',name:'Demo Visitor',role:'STAFF'},expiresAt:new Date(Date.now()+8*3600000).toISOString()}:{})});
 await page.addInitScript(()=>localStorage.setItem('pos-lang','en'));
 await page.route('**/api/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  let body;
  if(path==='/api/auth/session')body=access();
  else if(path==='/api/auth/demo'){
   expect(route.request().method()).toBe('POST');
   expect(route.request().headers()['x-csrf-token']).toBe(csrf);
   authenticated=true;entries++;body=access();
  }else if(path==='/api/settings')body={shopName:'Fictional Demo Shop',lowStock:5};
  else if(['/api/products','/api/customers'].includes(path))body=[];
  else throw new Error(`Unexpected request ${path}`);
  await route.fulfill({contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.goto('/');
 await expect(page.locator('.home-tile.blue')).toBeVisible();
 await expect(page.locator('.demo-banner')).toBeVisible();
 await expect(page.locator('input[name="password"]')).toHaveCount(0);
 expect(entries).toBe(1);
 await page.reload();
 await expect(page.locator('.home-tile.blue')).toBeVisible();
 expect(entries).toBe(1);
 authenticated=false;
 await page.locator('.statusbar button').first().click();
 await expect.poll(()=>entries).toBe(2);
 await expect(page.locator('.home-tile.blue')).toBeVisible();
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('pos-profile')).demoMode)).toBe(true);
});

test('the private shop still asks for login and never starts a demo session',async({page})=>{
 let demoRequests=0;
 await page.route('**/api/auth/demo',route=>{demoRequests++;return route.abort();});
 await page.goto('/');
 await expect(page.locator('input[name="username"]')).toBeVisible();
 await expect(page.locator('input[name="password"]')).toBeVisible();
 await expect(page.locator('.home-tile')).toHaveCount(0);
 expect(demoRequests).toBe(0);
});
