import React,{useEffect,useRef,useState} from 'react';
import {decodeCost,toPaise} from '@alraiyan/core';
import {money,post} from './lib.js';
import {Button,Field,Notice} from './ui.jsx';

export default function CostCodeDecoder({cipher}){
 const [code,setCode]=useState(''),[decoded,setDecoded]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const request=useRef(0);
 useEffect(()=>()=>{request.current++;},[]);
 useEffect(()=>{request.current++;setDecoded(null);setError('');setBusy(false);},[cipher]);
 function edit(value){request.current++;setCode(value.toUpperCase());setDecoded(null);setError('');setBusy(false);}
 async function submit(event){
  event.preventDefault();const ticket=++request.current,normalized=code.trim().toUpperCase();setDecoded(null);setError('');
  if(!normalized){setError('Enter a cost code.');setBusy(false);return;}
  setBusy(true);
  try{
   let amount;
   try{({amount}=await post('/cost-code/decode',{code:normalized}));}
   catch(e){
    // Keep decoding available offline with the Owner's cached shop mapping.
    if(cipher&&(e.status===0||e.status>=500))amount=decodeCost(normalized,cipher);
    else throw e;
   }
   if(ticket===request.current)setDecoded(money(toPaise(amount)));
  }catch(e){if(ticket===request.current)setError(e.message);}
  finally{if(ticket===request.current)setBusy(false);}
 }
 return <form onSubmit={submit} aria-label="Decode a cost code">
  <Field label="Cost code" value={code} onChange={e=>edit(e.target.value)} maxLength={100} autoCapitalize="characters" autoCorrect="off" spellCheck={false}/>
  <Button type="submit" disabled={busy}>{busy?'Decoding…':'Decode'}</Button>
  <Notice error>{error}</Notice>
  {decoded!==null&&<output className="cost-preview" aria-label="Decoded cost" role="status">{decoded}</output>}
 </form>;
}
