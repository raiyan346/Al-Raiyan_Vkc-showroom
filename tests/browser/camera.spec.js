import {test,expect} from '@playwright/test';
import JsBarcode from 'jsbarcode';
import {browserLogin} from './auth-helper.js';

function barcodeImage(value,format){
 const target={};JsBarcode(target,value,{format,displayValue:false});
 const bits=target.encodings.map(part=>part.data).join('');
 const bars=[...bits].map((bit,index)=>bit==='1'?`<rect x="${20+index*2}" y="12" width="2" height="100"/>`:'').join('');
 return 'data:image/svg+xml;base64,'+Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${bits.length*2+40}" height="124"><rect width="100%" height="100%" fill="white"/><g fill="black">${bars}</g></svg>`).toString('base64');
}

async function cameraFeed(page,image,options={}){
 await page.addInitScript(({image,options})=>{
  window.__cameraStreams=[];window.__nativeAttempts=0;window.__focusAttempts=0;window.__cameraSettings=[];
  if(options.noEnumeration)navigator.mediaDevices.enumerateDevices=async()=>{throw new Error('Device list unavailable');};
  if(options.brokenNative||options.nativePending){
   window.BarcodeDetector=class{
    static async getSupportedFormats(){return ['code_128','code_39','ean_13','ean_8','upc_a','upc_e'];}
    async detect(){window.__nativeAttempts++;if(options.nativePending)return new Promise(()=>{});throw new Error('Native detector unavailable');}
   };
  }else delete window.BarcodeDetector;
  navigator.mediaDevices.getUserMedia=async()=>{
   const canvas=document.createElement('canvas');canvas.width=options.portrait?720:1280;canvas.height=options.portrait?1280:720;
   const context=canvas.getContext('2d'),barcode=new Image();barcode.src=image;await barcode.decode();
   const draw=()=>{
    context.fillStyle='white';context.fillRect(0,0,canvas.width,canvas.height);context.save();
    context.translate(canvas.width/2,options.offCentre?90:canvas.height/2);context.rotate((options.angle||0)*Math.PI/180);
    if(!options.blank)context.drawImage(barcode,-barcode.width/2,-barcode.height/2);context.restore();
   };
   draw();const timer=setInterval(draw,100),stream=canvas.captureStream(10);
   const track=stream.getVideoTracks()[0],originalStop=track.stop.bind(track);
   if(options.controls){
    let constraints={width:{ideal:1920}};
    track.getCapabilities=()=>({focusMode:['continuous'],torch:true,zoom:{min:1,max:4,step:.1}});
    track.getConstraints=()=>constraints;
    track.applyConstraints=async value=>{constraints=value;window.__cameraSettings.push(value);};
   }
   if(options.unsupportedFocus){
    track.getCapabilities=()=>({focusMode:['continuous']});
    track.applyConstraints=async()=>{window.__focusAttempts++;throw new DOMException('Focus unavailable','OverconstrainedError');};
   }
   track.stop=()=>{clearInterval(timer);originalStop();};
   window.__cameraStreams.push(stream);return stream;
  };
 },{image,options});
}

async function scan(page,request,{value='ARDEMO000001',format='CODE128',options={}}={}){
 const auth=await browserLogin(page,request);
 if(value!=='ARDEMO000001'){
  const response=await request.post('/api/articles',{headers:{Origin:new URL(page.url()).origin,'X-CSRF-Token':auth.csrfToken},data:{brand:'Camera Test',articleNumber:`CAMERA-${format}-${value}`,name:`Camera ${format}`,category:'Sandals',variants:[{size:'8',color:'Black',mrp:59900,sellingPrice:45000,purchasePrice:30000,quantity:5,barcodes:[{value,format:format==='UPC'?'UPCA':format,type:'MANUFACTURER'}]}]}});
  expect(response.ok()).toBeTruthy();
 }
 await cameraFeed(page,barcodeImage(value,format),options);
 await page.goto('/');await page.locator('.home-tile.blue').click();await page.getByRole('button',{name:'Camera barcode scanner'}).click();
 await expect(page.locator('.cart-table tbody tr')).toHaveCount(1,{timeout:10000});
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await expect(page.locator('.cart-table .stepper strong')).toHaveText('1');
 await page.waitForFunction(()=>window.__cameraStreams.every(stream=>stream.getTracks().every(track=>track.readyState==='ended')));
}

test('live camera reads an off-centre barcode without requiring a photo',async({page,request})=>{
 await scan(page,request,{options:{offCentre:true}});
});

test('portrait camera reads a rotated barcode and falls back if the native detector fails',async({page,request})=>{
 await scan(page,request,{options:{portrait:true,angle:90,brokenNative:true}});
 expect(await page.evaluate(()=>window.__nativeAttempts)).toBeGreaterThan(0);
});

test('native detection that never returns cannot block live barcode decoding',async({page,request})=>{
 await scan(page,request,{options:{nativePending:true}});
 expect(await page.evaluate(()=>window.__nativeAttempts)).toBeGreaterThan(0);
});

test('unsupported autofocus and device enumeration do not stop a working camera',async({page,request})=>{
 await scan(page,request,{options:{unsupportedFocus:true,noEnumeration:true}});
 expect(await page.evaluate(()=>window.__focusAttempts)).toBeGreaterThan(0);
});

test('closing during the permission request releases a camera that arrives late',async({page,request})=>{
 await browserLogin(page,request);
 await page.addInitScript(()=>{
  navigator.mediaDevices.getUserMedia=()=>new Promise(resolve=>{
   window.__allowCamera=()=>{
    const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;
    window.__lateCamera=canvas.captureStream(5);resolve(window.__lateCamera);
   };
  });
 });
 await page.goto('/');await page.locator('.home-tile.blue').click();await page.getByRole('button',{name:'Camera barcode scanner'}).click();
 await page.waitForFunction(()=>typeof window.__allowCamera==='function');
 await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
 await page.evaluate(()=>window.__allowCamera());
 await page.waitForFunction(()=>window.__lateCamera.getTracks().every(track=>track.readyState==='ended'));
 await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('autofocus, flashlight and zoom preserve camera constraints and can be changed',async({page,request})=>{
 await browserLogin(page,request);await cameraFeed(page,barcodeImage('ARDEMO000001','CODE128'),{controls:true,blank:true});
 await page.goto('/');await page.locator('.home-tile.blue').click();await page.getByRole('button',{name:'Camera barcode scanner'}).click();
 const dialog=page.getByRole('dialog');
 await dialog.getByRole('button',{name:'Flashlight on',exact:true}).click();
 await dialog.getByRole('button',{name:'Flashlight off',exact:true}).click();
 const zoom=dialog.getByRole('slider',{name:'Camera zoom'});await zoom.focus();await zoom.press('ArrowRight');
 await expect.poll(()=>page.evaluate(()=>window.__cameraSettings.at(-1)?.advanced[0].zoom)).toBe(1.1);
 const settings=await page.evaluate(()=>window.__cameraSettings.at(-1));
 expect(settings.width.ideal).toBe(1920);expect(settings.advanced).toHaveLength(1);
 expect(settings.advanced[0]).toMatchObject({focusMode:'continuous',torch:false,zoom:1.1});
 await dialog.getByRole('button',{name:'Close',exact:true}).click();
 await page.waitForFunction(()=>window.__cameraStreams.every(stream=>stream.getTracks().every(track=>track.readyState==='ended')));
});

for(const [format,value] of [['CODE39','CAM39A2026'],['EAN13','5901234123457'],['EAN8','96385074'],['UPC','012345678905'],['UPCE','01234565'],['UPCE','11000099']]){
 test(`live camera decodes ${format} ${value} and selects its linked product`,async({page,request})=>{
  await scan(page,request,{format,value});
 });
}
