import {test,expect} from "bun:test";
import {verifyPresence} from "./verify";
async function fixture(respond:(images:string[],call:number)=>Response){
 let calls=0;const previous=process.env.LOCAL_VISION_URL;
 const server=Bun.serve({hostname:"127.0.0.1",port:0,fetch:async request=>{const body=await request.json() as {messages:{images:string[]}[]};return respond(body.messages[0].images,++calls);}});
 process.env.LOCAL_VISION_URL=`http://127.0.0.1:${server.port}`;
 return {calls:()=>calls,close(){server.stop(true);if(previous===undefined)delete process.env.LOCAL_VISION_URL;else process.env.LOCAL_VISION_URL=previous;}};
}
const answer=(animalVisible:boolean)=>Response.json({message:{content:JSON.stringify({animalVisible})}});
test("presence sees animals between the formerly selected first/middle/last frames",async()=>{
 const f=await fixture(images=>answer(images.includes("animal-at-seven")));
 try{const images=Array.from({length:12},(_,i)=>i===7?"animal-at-seven":"empty");expect(await verifyPresence(images)).toBe(true);expect(f.calls()).toBe(2);}finally{f.close();}
});
test("negative presence requires every candidate batch to return false",async()=>{
 const f=await fixture(()=>answer(false));try{expect(await verifyPresence(Array(12).fill("empty"))).toBe(false);expect(f.calls()).toBe(3);}finally{f.close();}
});
test("failed verification remains retryable instead of becoming a negative label",async()=>{
 const f=await fixture((_,call)=>call===2?new Response("Unavailable",{status:503}):answer(false));try{await expect(verifyPresence(Array(12).fill("empty"))).rejects.toThrow("unavailable");}finally{f.close();}
});
