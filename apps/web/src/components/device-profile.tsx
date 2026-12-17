"use client";
import { useDates } from "./date-preferences";
import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import useSWR from "swr";
import { ArrowLeft, Pencil, Clock3, Utensils, History, AlertCircle } from "lucide-react";
import { DeviceFood } from "./device-food";
import { DeviceMoments } from "./device-moments";
import { LiveCamera } from "./live-camera";
import { FountainReading } from "./fountain-reading";
import { Button } from "./ui/button";
import type { Device, Recording, Household, Pet } from "@/lib/types";
async function read<T>(url:string):Promise<T>{const r=await fetch(url);const data=await r.json();if(!r.ok)throw new Error(data.error??"Could not load device.");return data;}
type Details={feedingPlans:{label:string;time:string;days:string[];amount:number;unit:string}[];scheduleSource:string|null;latestFeed:{time:string;status:string}|null;ip?:string;firmware:string|null;hardwareVersion:string|null;capturedAt:string|null;online:boolean|null;nextFeedingTime:string|null;nextFeedingQuantity:number|null;portionUnit:string|null};
export function DeviceProfile({id}:{id:string}) {
  const {dateTime}=useDates();
  const {data,error,mutate}=useSWR<{device:Device;canManage:boolean;details:Details}>(`/api/v1/devices/${id}`,read);
  const {data:home}=useSWR<Household>("/api/v1/household",read);
  const {data:animals}=useSWR<{pets:Pet[]}>("/api/v1/pets",read);
  const {data:clips,mutate:reloadClips}=useSWR<{recordings:Recording[]}>(`/api/v1/recordings?deviceId=${id}`,read,{refreshInterval:15000});
  const [editing,setEditing]=useState(false),[saving,setSaving]=useState(false),[message,setMessage]=useState("");
  if(error)return <p role="alert">{error.message}</p>;
  if(!data)return <p>Opening your device…</p>;
  const {device,details}=data;
  return <div className="animal-profile">
    <Link href="/app/devices" className="section-link profile-back-link"><ArrowLeft size={18}/> Devices</Link>
    <header className="device-profile-heading"><div><p className="tiny-label">{device.model??device.kind}</p><h1>{device.name}</h1><p>{device.location||"Location not added"}</p></div></header>
    <div className="device-overview-grid">
      <section className="profile-panel device-media-panel">
        {device.streamKey?<LiveCamera device={device} inline/>:<Image src={device.kind==="fountain"?"/devices/petlibro-dockstream-2-black.png":"/devices/petlibro-granary-white.png"} alt={device.name} width={600} height={420} className="device-profile-product"/>}
        {device.kind==="fountain"&&<FountainReading deviceId={id} householdId={home?.id}/>}
      </section>
      <aside className="profile-panel device-details-panel" aria-label="Device details">
        <div className="profile-section-heading"><h2>Device details</h2>{data.canManage&&!editing&&<Button variant="outline" onClick={()=>{setMessage("");setEditing(true);}}><Pencil size={15}/> Edit device</Button>}</div>
        {editing&&<form className="device-settings-form" onSubmit={async e=>{
          e.preventDefault();const fields=new FormData(e.currentTarget);setSaving(true);setMessage("");
          try{const r=await fetch(`/api/v1/devices/${id}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:fields.get("name"),location:fields.get("location")})});if(!r.ok)throw new Error((await r.json()).error??"Could not save device.");await mutate();setEditing(false);setMessage("Device details saved.");}
          catch(e){setMessage(e instanceof Error?e.message:"Could not save device.");}finally{setSaving(false);}
        }}><label>Name<input name="name" defaultValue={device.name} maxLength={80} required/></label><label>Location<input name="location" defaultValue={device.location??""} placeholder="e.g. Kitchen or Barn" maxLength={120}/><small>A room or area label in Niblie.</small></label>{message&&<p role="alert" className="device-save-error">{message}</p>}<div className="device-edit-actions"><Button type="button" variant="outline" disabled={saving} onClick={()=>setEditing(false)}>Cancel</Button><Button disabled={saving}>{saving?"Saving…":"Save device"}</Button></div></form>}
        {!editing&&message&&<p role="status">{message}</p>}
        <dl className="device-facts"><div><dt>Model</dt><dd>{device.model??"Not specified"}</dd></div><div><dt>Camera</dt><dd>{device.streamKey?"Configured":"No camera"}</dd></div>{details.firmware&&<div><dt>Firmware</dt><dd>{details.firmware}</dd></div>}{details.hardwareVersion&&<div><dt>Hardware</dt><dd>{details.hardwareVersion}</dd></div>}{details.ip&&<div><dt>IP address · admins only</dt><dd>{details.ip}</dd></div>}<div><dt>Status</dt><dd>{details.online==null?"Live status not connected":details.online?"Online when last checked in PETLIBRO":"Offline when last checked in PETLIBRO"}</dd></div></dl>
        {details.capturedAt&&<p className="device-last-checked">Details checked {dateTime(details.capturedAt)}. Cloud polling is paused.</p>}
        {device.kind.includes("feeder")&&<DeviceFood id={id} editable={["owner","admin","editor"].includes(home?.role??"")}/>}
        {device.kind.includes("feeder")&&<section className="device-schedule" aria-label="Feeding schedule">
          <div className="schedule-heading"><span className="schedule-icon"><Clock3 size={19}/></span><h3>Feeding schedule</h3><span className="schedule-readonly">Read only</span></div>
          {details.feedingPlans?.length?<>{details.feedingPlans.map((plan,index)=><div key={index} className="schedule-plan"><div className="schedule-values"><div><span className="schedule-caption">{plan.label} · {plan.days.length===7?"Every day":plan.days.join(", ")}</span><strong className="schedule-time">{plan.time}</strong></div><div><span className="schedule-caption"><Utensils size={13}/> Amount</span><strong className="schedule-quantity">{plan.amount}<small> {plan.unit}</small></strong></div></div></div>)}<p className="schedule-note">Read-only schedule saved from PETLIBRO. Automatic synchronisation is pending.</p></>:details.nextFeedingTime?<><div className="schedule-values"><div><span className="schedule-caption">Last reported next feed</span><strong className="schedule-time">{details.nextFeedingTime}</strong></div>{details.nextFeedingQuantity!=null&&<div><span className="schedule-caption"><Utensils size={13}/> Portion setting</span><strong className="schedule-quantity">{details.nextFeedingQuantity}<small> portions</small></strong></div>}</div>{details.portionUnit&&<p className="schedule-unit">{details.portionUnit==="1/12-cup portions"?"1 portion = 1/12 cup":details.portionUnit}</p>}<p className="schedule-note">The full schedule isn’t connected yet. Edit feeding times in PETLIBRO.</p></>:<p className="schedule-note">The schedule isn’t connected yet. View and edit feeding times in PETLIBRO.</p>}
          <p className="schedule-saved"><History size={14}/>{details.capturedAt?`Saved ${dateTime(details.capturedAt)}`:"Saved reading"}</p>
          {details.latestFeed?.status==="failed"&&<div className="inline-error" role="status"><AlertCircle size={20}/><div><strong>Feed reported failed</strong><p>PETLIBRO reported the {details.latestFeed.time} feed as failed. Check the feeder and food supply.</p></div></div>}
        </section>}
      </aside>
    </div>
    <DeviceMoments recordings={clips?.recordings??[]} pets={animals?.pets??[]} editable={["owner","admin","editor"].includes(home?.role??"")} onSaved={reloadClips}/>

  </div>;
}
