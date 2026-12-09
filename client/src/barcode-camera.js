import {BrowserCodeReader} from '@zxing/browser';
import {BarcodeFormat,DecodeHintType} from '@zxing/library';
import ProductBarcodeReader from './ProductBarcodeReader.js';

const formats=[BarcodeFormat.EAN_13,BarcodeFormat.EAN_8,BarcodeFormat.UPC_A,BarcodeFormat.UPC_E,BarcodeFormat.CODE_128,BarcodeFormat.CODE_39];
const nativeFormats=['ean_13','ean_8','upc_a','upc_e','code_128','code_39'];

export function createBarcodeReader(){
 const hints=new Map([
  [DecodeHintType.POSSIBLE_FORMATS,formats.filter(format=>format!==BarcodeFormat.UPC_E)],
  [DecodeHintType.TRY_HARDER,true],
 ]);
 return new BrowserCodeReader(new ProductBarcodeReader(hints),hints);
}

export async function nativeBarcodeDetector(){
 try{
  if(typeof globalThis.BarcodeDetector!=='function')return null;
  const supported=typeof BarcodeDetector.getSupportedFormats==='function'?await BarcodeDetector.getSupportedFormats():nativeFormats;
  const available=nativeFormats.filter(format=>supported.includes(format));
  return available.length?new BarcodeDetector({formats:available}):null;
 }catch{return null;}
}

export function decodeVideoFrame(reader,video,canvas,attempt){
 const width=video.videoWidth,height=video.videoHeight;
 if(video.readyState<2||!width||!height)return null;
 // Search the full image, then try slight rotations and a closer view.
 // TRY_HARDER also searches off-centre rows and vertical barcodes.
 const close=attempt%4===3,sourceWidth=width*(close?0.7:1),sourceHeight=height*(close?0.7:1);
 const scale=Math.min(1,1280/Math.max(sourceWidth,sourceHeight));
 canvas.width=Math.max(1,Math.round(sourceWidth*scale));canvas.height=Math.max(1,Math.round(sourceHeight*scale));
 let context;
 try{context=canvas.getContext('2d',{willReadFrequently:true});}catch{context=canvas.getContext('2d');}
 if(!context)return null;
 context.fillStyle='white';context.fillRect(0,0,canvas.width,canvas.height);
 context.translate(canvas.width/2,canvas.height/2);
 context.rotate(([0,-12,12,0][attempt%4])*Math.PI/180);
 context.drawImage(video,(width-sourceWidth)/2,(height-sourceHeight)/2,sourceWidth,sourceHeight,-canvas.width/2,-canvas.height/2,canvas.width,canvas.height);
 return reader.decodeFromCanvas(canvas);
}

export function applyCameraSettings(track,settings){
 const constraints=track.getConstraints?.()||{};
 return track.applyConstraints({...constraints,advanced:[Object.assign({},...(constraints.advanced||[]),settings)]});
}
