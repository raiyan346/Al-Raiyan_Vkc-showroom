import {test,expect} from '@playwright/test';
import {encodeCost} from '../../packages/core/index.js';
import {browserLogin} from './auth-helper.js';

async function settingsPage(page,request,role='owner'){
 await browserLogin(page,request,role);
 await page.locator('.header-tools').getByRole('button',{name:'Settings',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Settings',level:1,exact:true})).toBeVisible();
 return page.getByRole('form',{name:'Decode a cost code'});
}

test('permanent cipher cannot be edited, settings save and decoder handles edits, errors and Enter',async({page,request})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const decoder=await settingsPage(page,request);
 const {cipher}=await(await request.get('/api/settings')).json();
 for(let i=0;i<10;i++){
  const letter=page.getByLabel(`Cipher letter for ${i}`,{exact:true});
  await expect(letter).toHaveValue(cipher[i]);await expect(letter).toHaveAttribute('readonly','');
 }
 await page.getByRole('button',{name:'Save settings',exact:true}).click();
 await expect(page.getByRole('status').filter({hasText:'Settings saved.'})).toBeVisible();
 expect((await(await request.get('/api/settings')).json()).cipher).toBe(cipher);
 const input=decoder.getByLabel('Cost code',{exact:true}),output=decoder.getByLabel('Decoded cost');
 for(const [amount,value] of [[300,'₹300.00'],[1250,'₹1,250.00'],[0,'₹0.00'],[12.5,'₹12.50']]){
  await input.fill('  '+encodeCost(amount,cipher).toLowerCase()+'  ');await expect(output).toHaveCount(0);
  await input.press('Enter');await expect(output).toHaveText(value);
 }
 await input.fill('???');await expect(output).toHaveCount(0);await input.press('Enter');
 await expect(decoder.getByRole('alert')).toContainText('Unknown letter');await expect(output).toHaveCount(0);
 await input.fill(encodeCost(300,cipher));await expect(decoder.getByRole('alert')).toHaveCount(0);
 await input.press('Enter');await expect(output).toHaveText('₹300.00');
 await input.fill('   ');await input.press('Enter');await expect(decoder.getByRole('alert')).toContainText('Enter a cost code');await expect(output).toHaveCount(0);
 expect(errors).toEqual([]);
});

test('late decode responses cannot display the cost of an earlier input',async({page,request})=>{
 const decoder=await settingsPage(page,request),input=decoder.getByLabel('Cost code',{exact:true}),output=decoder.getByLabel('Decoded cost');
 let release,intercepted;const ready=new Promise(resolve=>{intercepted=resolve;});
 await page.route('**/api/cost-code/decode',async route=>{intercepted();await new Promise(resolve=>{release=resolve;});await route.fulfill({json:{amount:300}});});
 await input.fill('EXAMPLE');await decoder.getByRole('button',{name:'Decode',exact:true}).click();await ready;
 await input.fill('DIFFERENT');const response=page.waitForResponse('**/api/cost-code/decode');release();await(await response).finished();
 await expect(decoder.getByRole('button',{name:'Decode',exact:true})).toBeEnabled();
 await expect(output).toHaveCount(0);await expect(decoder.getByRole('alert')).toHaveCount(0);
});

test('offline Owner decoding uses the saved mapping; authorization errors never fall back',async({page,request,context})=>{
 const decoder=await settingsPage(page,request),{cipher}=await(await request.get('/api/settings')).json();
 const input=decoder.getByLabel('Cost code',{exact:true}),output=decoder.getByLabel('Decoded cost');
 await context.setOffline(true);await input.fill(encodeCost(12.5,cipher));await input.press('Enter');await expect(output).toHaveText('₹12.50');
 await context.setOffline(false);
 await page.route('**/api/cost-code/decode',route=>route.fulfill({status:403,json:{error:'Owner access required.'}}));
 await input.fill(encodeCost(300,cipher));await input.press('Enter');await expect(decoder.getByRole('alert')).toContainText('Owner access required.');await expect(output).toHaveCount(0);
});

test('Staff settings never show the secret cipher or decoder',async({page,request})=>{
 const decoder=await settingsPage(page,request,'staff');await expect(decoder).toHaveCount(0);await expect(page.locator('.cipher-grid')).toHaveCount(0);
 expect((await(await request.get('/api/settings')).json()).cipher).toBeUndefined();
});
