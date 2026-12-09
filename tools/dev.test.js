import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {inspectDevServers} from './dev.js';

async function server(t,handler){
 const instance=createServer(handler);
 await new Promise(resolve=>instance.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>{instance.close(resolve);instance.closeAllConnections();}));
 return {instance,url:`http://127.0.0.1:${instance.address().port}`};
}

async function unused(t){
 const {instance,url}=await server(t,(_req,res)=>res.end());
 await new Promise(resolve=>instance.close(resolve));
 return url;
}

const web=(_req,res)=>res.end('<title>Al-Raiyan VKC Show Room · POS</title>');
const api=(req,res)=>{
 res.setHeader('Content-Type','application/json');
 res.end(JSON.stringify(req.url==='/api/health'?{ok:true}:{demoMode:false,registrationEnabled:false}));
};

test('a second start reuses the healthy frontend and API without launching duplicates',async t=>{
 const frontend=await server(t,web),backend=await server(t,api);
 const result=await inspectDevServers({webUrl:frontend.url,apiUrl:backend.url});
 assert.deepEqual(result.commands,[]);
 assert.deepEqual(result.reused,['API','WEB']);
});

test('a cold start launches both parts',async t=>{
 const webUrl=await unused(t),apiUrl=await unused(t);
 const result=await inspectDevServers({webUrl,apiUrl});
 assert.deepEqual(result.commands.map(command=>command.name),['API','WEB']);
});

test('a running API is kept while only the missing frontend starts',async t=>{
 const backend=await server(t,api),webUrl=await unused(t);
 const result=await inspectDevServers({webUrl,apiUrl:backend.url});
 assert.deepEqual(result.commands.map(command=>command.name),['WEB']);
 assert.deepEqual(result.reused,['API']);
});

test('a running frontend is kept while only the missing API starts',async t=>{
 const frontend=await server(t,web),apiUrl=await unused(t);
 const result=await inspectDevServers({webUrl:frontend.url,apiUrl});
 assert.deepEqual(result.commands.map(command=>command.name),['API']);
 assert.deepEqual(result.reused,['WEB']);
});

test('a port owned by a different app is reported without stopping it',async t=>{
 const foreign=await server(t,(_req,res)=>res.end('<title>Another app</title>'));
 const backend=await server(t,api);
 await assert.rejects(inspectDevServers({webUrl:foreign.url,apiUrl:backend.url}),/occupied by a different app/);
 assert.equal(foreign.instance.listening,true);
 assert.equal(backend.instance.listening,true);
});

test('an unhealthy API is reported without starting duplicate processes',async t=>{
 const frontend=await server(t,web);
 const backend=await server(t,(req,res)=>{
  if(req.url==='/api/health'){res.statusCode=503;res.end('Unavailable');}
  else api(req,res);
 });
 await assert.rejects(inspectDevServers({webUrl:frontend.url,apiUrl:backend.url}),/unhealthy shop API/);
 assert.equal(backend.instance.listening,true);
});
