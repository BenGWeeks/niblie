import {test,expect} from "bun:test";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {gallery} from "./client";
import {modelVersion,type Reference} from "./matching";
test("gallery correction relabels the reference cache and revoked approvals remove examples",async()=>{
 const previous={url:process.env.RECOGNITION_URL,token:process.env.RECOGNITION_TOKEN,cache:process.env.RECOGNITION_CACHE_DIR};
 const dir=await mkdtemp(join(tmpdir(),"niblie-cache-test-"));let calls=0;
 const server=Bun.serve({hostname:"127.0.0.1",port:0,fetch:async request=>{calls++;const body=await request.json() as {images:string[]};return Response.json({model:modelVersion,frames:body.images.map(()=>[{species:"cat",box:[0,0,100,100],detectionScore:.95,embedding:Array.from({length:512},(_,i)=>i===0?1:0)}])});}});
 process.env.RECOGNITION_URL=`http://127.0.0.1:${server.port}`;process.env.RECOGNITION_TOKEN=crypto.randomUUID()+crypto.randomUUID();process.env.RECOGNITION_CACHE_DIR=dir;
 try{
  const ref:Reference={id:crypto.randomUUID(),petId:crypto.randomUUID(),species:"Cat",source:"gallery",version:"same-image"},device=crypto.randomUUID(),fetchImage=async()=>[new Uint8Array([1,2,3])];
  expect((await gallery(device,[ref],fetchImage))[0].petId).toBe(ref.petId);
  const corrected={...ref,petId:crypto.randomUUID()};
  const next=await gallery(device,[corrected],fetchImage);
  expect(next).toHaveLength(1);expect(next[0].petId).toBe(corrected.petId);expect(calls).toBe(2);
  expect(await gallery(device,[{...corrected,species:"Goat"}],fetchImage)).toEqual([]);
  expect((await gallery(device,[corrected],fetchImage))[0].petId).toBe(corrected.petId);
  expect(calls).toBe(4);
  expect(await gallery(device,[],fetchImage)).toEqual([]);
 }finally{server.stop(true);await rm(dir,{recursive:true,force:true});for(const[key,value]of Object.entries({RECOGNITION_URL:previous.url,RECOGNITION_TOKEN:previous.token,RECOGNITION_CACHE_DIR:previous.cache})){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});

test("unavailable reference retrieval is retried rather than cached as complete",async()=>{
 const previous=process.env.RECOGNITION_CACHE_DIR,dir=await mkdtemp(join(tmpdir(),"niblie-cache-retry-"));process.env.RECOGNITION_CACHE_DIR=dir;
 try{const ref:Reference={id:crypto.randomUUID(),petId:crypto.randomUUID(),species:"Cat",source:"gallery",version:"same-image"};let attempts=0;const load=async()=>{attempts++;throw Error("Temporary reference failure");};const device=crypto.randomUUID();await expect(gallery(device,[ref],load)).rejects.toThrow("Temporary");await expect(gallery(device,[ref],load)).rejects.toThrow("Temporary");expect(attempts).toBe(2);}finally{await rm(dir,{recursive:true,force:true});if(previous===undefined)delete process.env.RECOGNITION_CACHE_DIR;else process.env.RECOGNITION_CACHE_DIR=previous;}
});
