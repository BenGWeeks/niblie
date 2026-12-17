import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {sampleFrames} from "./frames";
import {encode,gallery} from "./client";
import {verifyAppearance,verifyPresence} from "./verify";
import {matchFrames,cosine,type Reference} from "./matching";
const origin=process.env.NIBLIE_API_URL??process.env.PETS_API_URL??"http://localhost:3000",token=process.env.BRIDGE_INGEST_TOKEN;
if(!token||token.length<32)throw Error("Set private bridge credentials.");
const config=JSON.parse(await readFile(process.env.RECORDER_CONFIG??"services/bridge/recorders.local.json","utf8")) as {cameras:{deviceId:string}[]};
const onlyRecording=process.argv.find(v=>v.startsWith("--recording="))?.slice("--recording=".length);
if(onlyRecording&&!/^[a-f0-9-]{36}$/.test(onlyRecording))throw Error("Invalid moment selection.");
let stopping=false;for(const s of ["SIGTERM","SIGINT"] as const)process.on(s,()=>{stopping=true;});
async function request(path:string,init?:RequestInit){return fetch(new URL(path,origin),{...init,headers:{Authorization:`Bearer ${token}`,...init?.headers},signal:AbortSignal.timeout(15000)});}
async function cycle(deviceId:string){
 if(!/^[a-f0-9-]{36}$/.test(deviceId))throw Error("Invalid device binding.");
 const base=`/api/bridge/recognition?deviceId=${deviceId}`,response=await request(base);if(!response.ok)throw Error("Recognition references unavailable.");
 const data=await response.json() as {animals:{id:string;species:string;color:string;breed:string|null}[];references:Reference[];pending:{id:string;filename:string;durationSeconds:number;source:string;recognition:{referenceVersion?:string}|null}[]};
 data.references=data.references.filter(r=>!(process.env.RECOGNITION_EXCLUDED_MOMENTS??"").split(",").includes(r.id));
 const referenceVersion=createHash("sha256").update("appearance-v5-full-presence").update(JSON.stringify(data.references)).digest("hex");
 const queueResponse=await request(base+(onlyRecording?`&recordingId=${onlyRecording}`:`&revision=${referenceVersion}`));
 if(!queueResponse.ok)throw Error("Pending recognition queue unavailable.");
 data.pending=(await queueResponse.json() as typeof data).pending;
 const pending=data.pending.filter(p=>(onlyRecording||p.recognition?.referenceVersion!==referenceVersion)&&(!onlyRecording||p.id===onlyRecording)).sort((a,b)=>Number(b.source==="animal-camera")-Number(a.source==="animal-camera")).slice(0,10);if(!pending.length)return;
 const examples=await gallery(deviceId,data.references,async entry=>{if(entry.source==="confirmed-moment"&&entry.filename&&entry.durationSeconds)return (await sampleFrames(entry.filename,entry.durationSeconds)).map(s=>new Uint8Array(Buffer.from(s,"base64")));const r=await request(base+`&referenceId=${entry.id}`);if(!r.ok)throw Error("Reference unavailable.");return [new Uint8Array(await r.arrayBuffer())];});
 console.log(`Recognition reference library: ${examples.length} usable examples; ${pending.length} moments queued.`);
 for(const clip of pending){if(stopping)return;try{const images=await sampleFrames(clip.filename,clip.durationSeconds,12),frames=await encode(images,0.35),result=matchFrames(frames,examples);
 const verified=[];
 for(const match of result.matches){const animal=data.animals.find(a=>a.id===match.petId);if(!animal)continue;
  const candidates=examples.filter(e=>e.petId===match.petId).map(e=>({example:e,score:Math.max(-1,...frames.flat().map(d=>cosine(d.embedding,e.embedding)))})).sort((a,b)=>b.score-a.score);
  const refs:string[]=[],seen=new Set<string>();
  for(const {example:e} of candidates){if(seen.has(e.id))continue;seen.add(e.id);
   if(e.source==="confirmed-moment"&&e.filename&&e.durationSeconds){const samples=await sampleFrames(e.filename,e.durationSeconds);if(!samples[e.frameIndex??0])throw Error("Appearance reference unavailable.");refs.push(samples[e.frameIndex??0]);}else{const r=await request(base+`&referenceId=${e.id}`);if(!r.ok)throw Error("Appearance reference unavailable.");refs.push(Buffer.from(await r.arrayBuffer()).toString("base64"));}
   if(refs.length===2)break;
  }
  const relevant=frames.map((detections,index)=>({index,score:Math.max(-1,...detections.flatMap(d=>candidates.map(c=>cosine(d.embedding,c.example.embedding))))})).sort((a,b)=>b.score-a.score).slice(0,3).map(f=>images[f.index]);
  if(await verifyAppearance(relevant,refs,animal))verified.push(match);
 }
 const hadCandidate=result.matches.length>0;result.matches=verified;result.status=verified.length?"matched":"uncertain";if(hadCandidate&&!verified.length)result.reason="Candidate identity failed the independent appearance check";
 const presenceVerified=verified.length?true:frames.some(f=>f.length)?await verifyPresence(frames.flatMap((detections,index)=>detections.length?[images[index]]:[])):undefined;
 const saved=await request("/api/bridge/recognition",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({deviceId,recordingId:clip.id,recognition:{...result,referenceVersion,appearanceChecked:true,...(presenceVerified===undefined?{}:{presenceVerified}),appearanceModel:process.env.LOCAL_VISION_MODEL??"qwen3.5:4b"}})});if(saved.status===409)continue;if(!saved.ok)throw Error("Match save failed.");console.log(`Moment identity: ${result.status}; ${result.matches.length} suggestions.`);}catch{console.error("Moment recognition unavailable; existing labels preserved.");}}
}
while(!stopping){for(const camera of config.cameras){if(stopping)break;try{await cycle(camera.deviceId);}catch{console.error("Recognition cycle unavailable; will retry. Capture is independent.");}}if(process.argv.includes("--once")||onlyRecording)break;await Bun.sleep(15000);}
