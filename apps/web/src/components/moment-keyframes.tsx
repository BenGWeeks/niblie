"use client";
import { useState } from "react";
import Image from "next/image";
import { Film } from "lucide-react";
import { Button } from "./ui/button";
export function MomentKeyframes({id,onSeek}:{id:string;onSeek:(seconds:number)=>void}){
 const [frames,setFrames]=useState<{index:number;seconds:number}[]>([]),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 async function toggle(){if(open){setOpen(false);return;}setOpen(true);if(frames.length)return;setBusy(true);setError("");try{const r=await fetch(`/api/v1/recordings/${id}/frames`);if(!r.ok)throw Error();setFrames((await r.json()).frames);}catch{setError("Could not load keyframes. Close and reopen to retry.");}finally{setBusy(false);}}
 return <section className="moment-keyframes" aria-label="Moment keyframes"><Button variant="ghost" aria-expanded={open} onClick={()=>void toggle()}><Film size={16}/> {open?"Hide keyframes":"Show keyframes"}</Button>{open&&<>{busy&&<p role="status">Loading keyframes…</p>}{error&&<p role="alert">{error}</p>}<div className="keyframe-strip">{frames.map(f=><button key={f.index} type="button" aria-label={`Jump to ${f.seconds.toFixed(1)} seconds`} onClick={()=>onSeek(f.seconds)}><Image src={`/api/v1/recordings/${id}/frames?index=${f.index}`} alt="Sampled video frame" width={96} height={54} unoptimized onError={e=>{const image=e.currentTarget;const attempts=Number(image.dataset.retry??0);if(attempts<3){image.dataset.retry=String(attempts+1);setTimeout(()=>{if(image.isConnected)image.src=`/api/v1/recordings/${id}/frames?index=${f.index}&retry=${attempts+1}`;},1000*(attempts+1));}else image.alt="Preview unavailable — click to jump";}}/><span>{Math.floor(f.seconds/60)}:{String(Math.floor(f.seconds%60)).padStart(2,"0")}</span></button>)}</div>{!!frames.length&&<small>Sampled frames · click to jump. Behaviour events have not been analysed.</small>}</>}</section>;
}
