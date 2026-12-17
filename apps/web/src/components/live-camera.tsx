"use client";
import { useEffect,useRef,useState } from "react";
import { Camera, Maximize2, Play, Pause, Radio, RefreshCw, Volume2, VolumeX, X } from "lucide-react";
import { Button } from "./ui/button";
import type { Device } from "@/lib/types";
export function LiveCamera({device,onClose,inline=false}:{device:Device;onClose?:()=>void;inline?:boolean}) {
  const video=useRef<HTMLVideoElement>(null),retries=useRef(0);
  const [attempt,setAttempt]=useState(0),[error,setError]=useState("");
  const [connected,setConnected]=useState(false),[hasFrames,setHasFrames]=useState(false),[playing,setPlaying]=useState(false),[hasAudio,setHasAudio]=useState(false),[muted,setMuted]=useState(true);
  function retry(){retries.current=0;setError("");setConnected(false);setHasFrames(false);setPlaying(false);setAttempt(n=>n+1);}
  useEffect(()=>{
    const pc=new RTCPeerConnection(),controller=new AbortController(),remote=new MediaStream();
    let disposed=false,frames=0,lastProgress=Date.now(),reconnecting=false;
    pc.addTransceiver("video",{direction:"recvonly"});pc.addTransceiver("audio",{direction:"recvonly"});
    pc.ontrack=e=>{if(!video.current)return;if(!remote.getTracks().some(t=>t.id===e.track.id))remote.addTrack(e.track);video.current.srcObject=remote;if(e.track.kind==="audio")setHasAudio(true);void video.current.play().catch(()=>setPlaying(false));};
    pc.onconnectionstatechange=()=>{if(disposed)return;setConnected(pc.connectionState==="connected");if(pc.connectionState==="failed")setError("The camera connection was interrupted.");};
    async function connect(){try{await pc.setLocalDescription(await pc.createOffer());if(pc.iceGatheringState!=="complete")await new Promise<void>(resolve=>{const timer=setTimeout(resolve,2500);pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==="complete"){clearTimeout(timer);resolve();}};});if(disposed)return;const response=await fetch(`/api/v1/devices/${device.id}/live`,{method:"POST",headers:{"Content-Type":"application/sdp"},body:pc.localDescription?.sdp,signal:controller.signal});if(!response.ok){const body=await response.json();throw new Error(body.error??"The camera is unavailable.");}await pc.setRemoteDescription({type:"answer",sdp:await response.text()});}catch(e){if(!disposed)setError(e instanceof Error?e.message:"Could not open camera.");}}
    void connect();
    const watchdog=setInterval(()=>{
      const player=video.current;if(disposed||!player||reconnecting)return;
      const count=player.getVideoPlaybackQuality().totalVideoFrames;
      if(count>frames){frames=count;lastProgress=Date.now();setHasFrames(true);return;}
      // A deliberate pause keeps its last frame. An empty player is still waiting for video.
      if(player.paused&&frames>0)return;
      if(Date.now()-lastProgress<15000)return;
      setHasFrames(false);setConnected(false);setPlaying(false);
      if(retries.current<3){retries.current++;reconnecting=true;setError("");setAttempt(n=>n+1);}else setError("No fresh video is arriving. Reconnect the camera to try again.");
    },2000);
    return()=>{disposed=true;clearInterval(watchdog);controller.abort();pc.close();remote.getTracks().forEach(t=>t.stop());};
  },[device.id,attempt]);
  const live=connected&&hasFrames&&playing&&!error;
  const status=error?"Video unavailable":hasFrames&&!playing?"Paused":live?"Live":attempt?"Reconnecting":"Connecting";
  return <div className={inline?"inline-camera":"modal-backdrop"} role={inline?undefined:"presentation"}><section className={inline?"camera-modal inline-camera-panel":"camera-modal"} role={inline?"region":"dialog"} aria-modal={inline?undefined:true} aria-labelledby="camera-title"><header><div><span className="eyebrow">A LITTLE WINDOW INTO THEIR DAY</span><h2 id="camera-title">{inline?"Live camera":device.name}</h2></div>{!inline&&<Button variant="ghost" size="icon" onClick={onClose} aria-label="Close camera"><X/></Button>}</header><div className="live-stage"><video ref={video} autoPlay playsInline muted={muted} onPlaying={()=>setPlaying(true)} onPause={()=>setPlaying(false)}/>{(!hasFrames||error)&&<div className="camera-message"><Camera size={34}/><p role={error?"alert":"status"}>{error||(attempt?"Reconnecting to your camera…":"Waiting for live video…")}</p>{error&&<Button variant="outline" onClick={retry}><RefreshCw size={16}/> Reconnect camera</Button>}</div>}</div><footer><span className={`camera-live-badge ${live?"is-live":hasFrames&&!playing?"is-paused":"is-waiting"}`} role="status"><Radio size={16}/>{status}</span><div className="actions"><Button variant="outline" disabled={!hasAudio} title={hasAudio?"Listen to camera audio. Talk-back is not available in Niblie yet.":"This stream has no audio track."} onClick={()=>setMuted(!muted)} aria-label={muted?"Unmute camera":"Mute camera"}>{muted?<VolumeX size={18}/>:<Volume2 size={18}/>}</Button><Button variant="outline" onClick={()=>void video.current?.requestFullscreen().catch(()=>{})}><Maximize2 size={16}/> Full screen</Button><Button variant="outline" disabled={!connected||!hasFrames} onClick={()=>{const player=video.current;if(!player)return;if(player.paused)void player.play().catch(()=>setError("Press Play to resume the camera."));else player.pause();}}>{playing?<Pause size={16}/>:<Play size={16}/>} {playing?"Pause":"Play"}</Button></div></footer></section></div>;
}
