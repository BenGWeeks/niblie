import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir,readFile,rename,rm } from "node:fs/promises";
import { resolve } from "node:path";
import { and,eq } from "drizzle-orm";
import { z } from "zod";
import { apiError,household,HttpError } from "@/lib/access";
import { db } from "@/lib/db";
import { recordings } from "@/lib/schema";
const run=promisify(execFile),pending=new Map<string,Promise<void>>();
let active=0;
const queue:Array<()=>void>=[];
async function acquire(){if(active<2){active++;return;}await new Promise<void>(resolve=>queue.push(resolve));}
function release(){const next=queue.shift();if(next)next();else active--;}

export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){
 try{
  const ctx=await household(request.headers),id=z.uuid().parse((await params).id);
  const [clip]=await db.select().from(recordings).where(and(eq(recordings.id,id),eq(recordings.householdId,ctx.householdId)));
  if(!clip||!/^[a-zA-Z0-9_-]+\.mp4$/.test(clip.filename))throw new HttpError(404,"Recording not found.");
  const times=Array.from({length:6},(_,i)=>Math.round(i*Math.max(0,clip.durationSeconds-0.5)/5*100)/100);
  const value=new URL(request.url).searchParams.get("index");
  if(value===null)return Response.json({frames:times.map((seconds,index)=>({index,seconds}))},{headers:{"Cache-Control":"private, no-store"}});
  const index=z.coerce.number().int().min(0).max(5).parse(value),root=resolve(/* turbopackIgnore: true */ process.env.RECORDINGS_DIR??"./data/recordings"),folder=resolve(root,"frames"),filename=resolve(folder,`${clip.id}-${index}.jpg`);
  let bytes=await readFile(/* turbopackIgnore: true */ filename).catch(()=>null);
  if(!bytes){
   if(!pending.has(filename)){
    if(pending.size>=18)throw new HttpError(503,"Keyframes are busy. Try again shortly.");
    const job=(async()=>{await acquire();try{await mkdir(folder,{recursive:true});const temporary=resolve(folder,`${crypto.randomUUID()}.jpg`);try{await run("ffmpeg",["-hide_banner","-loglevel","error","-nostdin","-ss",String(times[index]),"-i",resolve(root,clip.filename),"-frames:v","1","-vf","scale=480:-2","-q:v","4","-y",temporary],{timeout:15000,maxBuffer:8192});await rename(temporary,filename);}finally{await rm(temporary,{force:true});}}finally{release();}})().finally(()=>pending.delete(filename));pending.set(filename,job);
   }
   await pending.get(filename);
   bytes=await readFile(/* turbopackIgnore: true */ filename);
  }
  return new Response(new Uint8Array(bytes),{headers:{"Content-Type":"image/jpeg","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
 }catch(e){return apiError(e);}
}
