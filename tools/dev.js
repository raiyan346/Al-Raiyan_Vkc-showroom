import concurrently from 'concurrently';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));

async function running(url,name,validate){
 let response;
 try{
  response=await fetch(url,{signal:AbortSignal.timeout(3000),redirect:'error'});
 }catch(error){
  if(error.cause?.code==='ECONNREFUSED')return false;
  throw new Error(`Cannot verify ${name} on port ${new URL(url).port}. Check its running terminal before starting another copy.`);
 }
 let valid=false;
 try{valid=response.ok&&await validate(response);}catch{}
 if(!valid)throw new Error(`Port ${new URL(url).port} is occupied by a different app or an unhealthy ${name}. Stop that process in its terminal before retrying.`);
 return true;
}

export async function inspectDevServers({webUrl='http://127.0.0.1:5173',apiUrl='http://127.0.0.1:3001'}={}){
 const [web,api]=await Promise.all([
  running(webUrl,'showroom frontend',async response=>(await response.text()).includes('<title>Al-Raiyan VKC Show Room')),
  running(apiUrl+'/api/config','shop API',async response=>{
   const config=await response.json();
   if(typeof config.demoMode!=='boolean'||config.registrationEnabled!==false)return false;
   const health=await fetch(apiUrl+'/api/health',{signal:AbortSignal.timeout(3000),redirect:'error'});
   return health.ok&&(await health.json()).ok===true;
  }),
 ]);
 const commands=[];
 if(!api)commands.push({name:'API',command:'npm run dev -w server'});
 if(!web)commands.push({name:'WEB',command:'npm run dev -w client'});
 return {commands,reused:[...(api?['API']:[]),...(web?['WEB']:[])]};
}

async function main(){
 try{
  const {commands,reused}=await inspectDevServers();
  if(!commands.length){
   console.log('Al-Raiyan POS is already running. Open http://localhost:5173');
   console.log('Use the existing server terminal to stop it with Ctrl+C.');
   return;
  }
  if(reused.length)console.log(`Reusing the running ${reused.join(' and ')}.`);
  console.log('Al-Raiyan POS: http://localhost:5173');
  const {result}=concurrently(commands,{cwd:root,prefix:'name',killOthersOn:['failure','success']});
  await result.catch(()=>{process.exitCode=1;});
 }catch(error){console.error(error.message);process.exitCode=1;}
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
