import {mkdtemp,readFile,readdir,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {resolve,join} from "node:path";
export async function sampleFrames(filename:string,duration:number,frameCount=6){
 if(!Number.isInteger(frameCount)||frameCount<6||frameCount>12)throw Error("Use 6–12 sampled frames.");
 if(!/^[a-f0-9-]{36}\.mp4$/.test(filename)||!Number.isFinite(duration)||duration<1)throw Error("Invalid private recording.");
 const dir=await mkdtemp(join(tmpdir(),"niblie-recognition-"));
 try{const child=Bun.spawn(["ffmpeg","-hide_banner","-loglevel","error","-nostdin","-i",resolve(process.env.RECORDINGS_DIR??"apps/web/data/recordings",filename),"-vf",`fps=1/${Math.max(.5,duration/frameCount)},scale=960:-2`,"-frames:v",String(frameCount),join(dir,"%02d.jpg")],{stdout:"ignore",stderr:"ignore"});const timer=setTimeout(()=>child.kill(),30000);try{if(await child.exited)throw Error("Could not sample moment.");}finally{clearTimeout(timer);}return await Promise.all((await readdir(dir)).filter(n=>n.endsWith(".jpg")).sort().map(async n=>(await readFile(join(dir,n))).toString("base64")));}finally{await rm(dir,{recursive:true,force:true});}
}
