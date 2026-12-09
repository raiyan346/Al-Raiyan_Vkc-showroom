import React,{useEffect,useRef,useState} from 'react';
import {Camera,Flashlight,Keyboard} from 'lucide-react';
import {BrowserMultiFormatReader} from '@zxing/browser';
import {BarcodeFormat} from '@zxing/library';
import {createBarcodeReader,nativeBarcodeDetector,decodeVideoFrame,applyCameraSettings} from './barcode-camera.js';
import {Modal,Button,Field,Notice} from './ui.jsx';

function stopStream(stream){stream?.getTracks?.().forEach(track=>track.stop());}
function cameraError(error){
 if(error?.name==='NotAllowedError'||error?.name==='SecurityError')return 'Camera permission was denied. Allow camera access in browser settings, or enter a barcode / upload a photo below.';
 if(error?.name==='NotFoundError')return 'No camera was found. Enter a barcode or upload a photo.';
 if(error?.name==='NotReadableError')return 'The camera is busy. Close other camera apps and try again.';
 return 'Could not start the camera. Try again, or use manual entry / a barcode photo.';
}

export default function CameraScanner({onScan,onClose}){
 const video=useRef(null),stream=useRef(null),timer=useRef(null),generation=useRef(0),handled=useRef(false),alive=useRef(true);
 const [error,setError]=useState(''),[manual,setManual]=useState(''),[devices,setDevices]=useState([]),[device,setDevice]=useState('');
 const [running,setRunning]=useState(false),[busy,setBusy]=useState(false),[torchAvailable,setTorchAvailable]=useState(false),[torch,setTorch]=useState(false),[zoomRange,setZoomRange]=useState(null),[zoom,setZoom]=useState(1);
 const current=ticket=>alive.current&&ticket===generation.current;

 function stop(){
  generation.current++;clearTimeout(timer.current);timer.current=null;
  stopStream(stream.current);stream.current=null;
  if(video.current){stopStream(video.current.srcObject);video.current.srcObject=null;}
 }
 function finish(value,format,ticket=generation.current){
  if(!current(ticket)||handled.current||!value?.trim())return;
  handled.current=true;stop();
  try{navigator.vibrate?.(80);}catch{}
  onScan(value.trim(),format);onClose();
 }

 function scan(ticket){
  const reader=createBarcodeReader(),canvas=document.createElement('canvas');
  let native=null,nativeBusy=false,attempt=0;
  nativeBarcodeDetector().then(detector=>{if(current(ticket))native=detector;});
  const frame=()=>{
   if(!current(ticket)||handled.current)return;
   const preview=video.current;
   if(preview?.readyState>=2&&preview.videoWidth&&preview.videoHeight){
    if(native&&!nativeBusy){
     nativeBusy=true;
     // Native detection must never block the cross-browser fallback.
     Promise.resolve().then(()=>native.detect(preview)).then(results=>{
      const result=results.find(item=>item.rawValue);
      if(result)finish(result.rawValue,result.format?.toUpperCase(),ticket);
     }).catch(()=>{native=null;}).finally(()=>{nativeBusy=false;});
    }
    try{
     const result=decodeVideoFrame(reader,preview,canvas,attempt++);
     if(result)finish(result.getText(),BarcodeFormat[result.getBarcodeFormat()],ticket);
    }catch{
     // No match in a frame is normal. Keep trying as focus/position changes.
    }
   }
   if(current(ticket)&&!handled.current)timer.current=setTimeout(frame,180);
  };
  timer.current=setTimeout(frame,100);
 }

 async function start(selected=''){
  stop();const ticket=generation.current;handled.current=false;
  setError('');setBusy(true);setRunning(false);setTorch(false);setTorchAvailable(false);setZoomRange(null);
  if(!window.isSecureContext){setError('Camera scanning needs HTTPS or localhost. Manual entry and image upload still work.');setBusy(false);return;}
  if(!navigator.mediaDevices?.getUserMedia){setError('This browser cannot open a camera. Use Safari/Chrome on HTTPS, manual entry, or a photo.');setBusy(false);return;}
  try{
   const preferred=selected?{deviceId:{exact:selected}}:{facingMode:{ideal:'environment'}};
   let acquired;
   try{acquired=await navigator.mediaDevices.getUserMedia({audio:false,video:{...preferred,width:{ideal:1920},height:{ideal:1080}}});}
   catch(error){
    if(!current(ticket))return;
    if(!['OverconstrainedError','TypeError'].includes(error?.name)&&!(selected&&error?.name==='NotFoundError'))throw error;
    acquired=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'}}});
   }
   // A late permission response must not replace a newer camera preview.
   if(!current(ticket)){stopStream(acquired);return;}
   stream.current=acquired;video.current.srcObject=acquired;await video.current.play();
   if(!current(ticket))return;
   setRunning(true);scan(ticket);
   const track=acquired.getVideoTracks()[0];let capabilities={};
   try{capabilities=track.getCapabilities?.()||{};}catch{}
   setTorchAvailable(capabilities.torch===true);
   const range=capabilities.zoom;
   if(range&&Number.isFinite(range.min)&&Number.isFinite(range.max)&&range.max>range.min){
    const limits={min:range.min,max:Math.min(range.max,Math.max(range.min,3)),step:range.step||.1};
    if(limits.max>limits.min){setZoomRange(limits);setZoom(Math.max(limits.min,Math.min(limits.max,track.getSettings?.().zoom??limits.min)));}
   }
   if(capabilities.focusMode?.includes('continuous'))Promise.resolve().then(()=>applyCameraSettings(track,{focusMode:'continuous'})).catch(()=>{});
   track.addEventListener?.('ended',()=>{
    if(current(ticket)&&!handled.current){stop();setRunning(false);setBusy(false);setError('The camera stopped. Tap Start camera to try again.');}
   });
   // Enumeration is optional and must not stop a working camera.
   try{
    BrowserMultiFormatReader.listVideoInputDevices().then(list=>{
     if(current(ticket)){setDevices(list);setDevice(track.getSettings?.().deviceId||selected);}
    }).catch(()=>{});
   }catch{}
  }catch(error){if(current(ticket)){stop();setError(cameraError(error));setRunning(false);setBusy(false);}}
  finally{if(current(ticket))setBusy(false);}
 }

 useEffect(()=>{alive.current=true;start();return()=>{alive.current=false;stop();};},[]);

 async function image(file){
  if(!file)return;
  if(file.size>10_000_000){setError('Choose a barcode photo smaller than 10 MB.');return;}
  stop();const ticket=generation.current;setRunning(false);setBusy(true);setError('');handled.current=false;
  const url=URL.createObjectURL(file);
  try{const result=await createBarcodeReader().decodeFromImageUrl(url);finish(result.getText(),BarcodeFormat[result.getBarcodeFormat()],ticket);}
  catch{if(current(ticket))setError('No supported barcode found. Use a clear, well-lit photo of the full barcode, including both white margins.');}
  finally{URL.revokeObjectURL(url);if(current(ticket))setBusy(false);}
 }
 async function cameraSetting(settings){
  const ticket=generation.current,track=stream.current?.getVideoTracks()[0];
  if(!track)return false;
  try{await applyCameraSettings(track,settings);return current(ticket);}
  catch{if(current(ticket))setError('This camera could not apply that setting. Continue scanning or select another camera.');return false;}
 }
 async function toggleTorch(){if(await cameraSetting({torch:!torch}))setTorch(!torch);}

 return <Modal title="Scan product / பொருள் ஸ்கேன்" onClose={onClose} className="scanner-dialog">
  <div className="camera-preview"><video ref={video} muted playsInline autoPlay aria-label="Barcode camera preview"/><div className="scanning-guide" aria-hidden="true"/><span>{running?'Scanning… Keep the full barcode and white margins visible':'Opening camera…'}</span></div>
  <p className="muted">Hold the phone about 15–25 cm away. Keep the barcode steady and well lit; adjust the distance until the bars look sharp.</p>
  <div className="actions scanner-actions"><Button onClick={()=>start(device)} disabled={busy}><Camera/>{busy?'Opening camera…':running?'Restart camera':'Start camera'}</Button>{devices.length>1&&<Field label="Camera"><select value={device} disabled={busy} onChange={event=>{setDevice(event.target.value);start(event.target.value);}}>{devices.map((item,index)=><option key={item.deviceId} value={item.deviceId}>{item.label||'Camera '+(index+1)}</option>)}</select></Field>}{torchAvailable&&<Button onClick={toggleTorch} disabled={busy}><Flashlight/>{torch?'Flashlight off':'Flashlight on'}</Button>}</div>
  {zoomRange&&<Field label={'Zoom · '+zoom.toFixed(1)+'×'}><input aria-label="Camera zoom" type="range" {...zoomRange} value={zoom} disabled={busy} onChange={event=>{const value=Number(event.target.value);setZoom(value);cameraSetting({zoom:value});}}/></Field>}
  <Notice error>{error}</Notice>
  <form onSubmit={event=>{event.preventDefault();if(manual.trim())finish(manual.trim());}} className="scanner-manual"><Field label="Manual barcode / பார்கோடு உள்ளிடு" value={manual} onChange={event=>setManual(event.target.value)} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={100}/><Button type="submit" variant="primary" disabled={!manual.trim()}><Keyboard/>Use barcode</Button></form>
  <Field label="Scan from photo / படத்திலிருந்து ஸ்கேன்"><input type="file" accept="image/*" onChange={event=>image(event.target.files[0])} disabled={busy}/></Field>
  <p className="muted">EAN-13 · EAN-8 · UPC-A · UPC-E · Code 128 · Code 39</p>
 </Modal>;
}
