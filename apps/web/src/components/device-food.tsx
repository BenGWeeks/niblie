"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { Plus, Wheat, AlertCircle } from "lucide-react";
import { DeviceCalibration } from "./device-calibration";
import { Button } from "./ui/button";
type Food={id:string;name:string;brand:string|null;calibrations:{id:string;sampleGrams:number;samplePieces:number;gramsPerPiece:number}[]};
async function read<T>(url:string):Promise<T>{const r=await fetch(url);if(!r.ok)throw new Error("Could not load food settings.");return r.json();}
export function DeviceFood({id,editable}:{id:string;editable:boolean}){
 const {data:library,mutate:reloadFoods,error:foodError}=useSWR<{foods:Food[]}>("/api/v1/foods",read);
 const {data:history,mutate:reloadHistory,error:historyError}=useSWR<{assignments:{foodId:string;calibrationId:string|null;endsAt:string|null}[]}>(`/api/v1/devices/${id}/food`,read);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[sample,setSample]=useState("30"),[calibrate,setCalibrate]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null);
 const foods=library?.foods??[],current=history?.assignments.find(a=>!a.endsAt),food=foods.find(f=>f.id===current?.foodId),calibration=food?.calibrations.find(c=>c.id===current?.calibrationId);
 async function assign(foodId:string,calibrationId:string|null){const r=await fetch(`/api/v1/devices/${id}/food`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({foodId:foodId||null,calibrationId})});if(!r.ok)throw new Error((await r.json()).error??"Could not save food.");await reloadHistory();}
 async function action(fn:()=>Promise<void>){setBusy(true);setError("");setNotice("");try{await fn();setNotice("Food saved for this device.");}catch(e){setError(e instanceof Error?e.message:"Could not save food.");}finally{setBusy(false);}}
 return <section className="device-food" aria-label="Currently feeding">
  <div className="profile-section-heading"><h3><Wheat size={18}/> Currently feeding</h3>{editable&&<Button size="icon" variant="outline" aria-label="Add a food" onClick={()=>{setError("");setCalibrate(false);dialog.current?.showModal();}}><Plus size={18}/></Button>}</div>
  {foodError||historyError?<p role="alert">Could not load food settings. Refresh to try again.</p>:<>{editable?<label>Food in this feeder<select aria-label="Food in this feeder" disabled={busy||!library||!history} value={current?.foodId??""} onChange={e=>{const selected=foods.find(f=>f.id===e.target.value);void action(()=>assign(selected?.id??"",selected?.calibrations[0]?.id??null));}}><option value="">No food selected</option>{foods.map(f=><option key={f.id} value={f.id}>{f.name}{f.brand?` · ${f.brand}`:""}</option>)}</select></label>:<p>{food?.name??"No food selected"}</p>}
  <p><Link href={food?`/app/foods/${food.id}`:"/app/foods"} className="section-link">{food?"Packaging & nutrition":"Manage food library"} →</Link></p>
  {calibration?<p className="food-calibration-summary">{calibration.sampleGrams} g = {calibration.samplePieces} biscuits · approximately {calibration.gramsPerPiece.toFixed(3)} g each</p>:<p className="food-calibration-summary">Biscuit weight has not been calibrated for this selection.</p>}</>}
  {food&&<DeviceCalibration key={`${id}:${food.id}`} deviceId={id} foodId={food.id} editable={editable} onSaved={async()=>{await reloadFoods();await reloadHistory();}}/>}
  {notice&&<p role="status">{notice}</p>}{error&&<div className="inline-error" role="alert"><AlertCircle size={18}/>{error}</div>}
  <dialog ref={dialog} className="move-photo-dialog" aria-labelledby={`food-heading-${id}`}><h2 id={`food-heading-${id}`}>Add a food</h2><form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void action(async()=>{const r=await fetch("/api/v1/foods",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:f.get("name"),brand:f.get("brand"),...(calibrate?{sampleGrams:Number(f.get("grams")),samplePieces:Number(f.get("pieces"))}:{})})});const created=await r.json();if(!r.ok)throw new Error(created.error??"Could not add food.");await reloadFoods();await assign(created.foodId,created.calibrationId);dialog.current?.close();});}}>
  <label>Food name<input name="name" maxLength={100} required placeholder="e.g. Chicken adult biscuits"/></label><label>Brand (optional)<input name="brand" maxLength={100}/></label>
  <label className="food-calibrate-toggle"><input type="checkbox" checked={calibrate} onChange={e=>setCalibrate(e.target.checked)}/> Add a weighed and counted sample</label>
  {calibrate&&<><label>Sample size<select value={sample} onChange={e=>setSample(e.target.value)} aria-label="Sample size"><option value="10">10 g</option><option value="20">20 g</option><option value="30">30 g</option><option value="custom">Custom</option></select></label><label>Actual sample weight (g)<input key={sample} name="grams" type="number" min="0.001" max="2000" step="0.001" defaultValue={sample==="custom"?"":sample} required/></label><label>Biscuits counted<input name="pieces" type="number" min="1" max="100000" step="1" required/></label><p>Weigh and count a sample of this food. This does not dispense food.</p></>}
  {error&&<p className="inline-error" role="alert">{error}</p>}<div className="dialog-actions"><Button variant="outline" type="button" disabled={busy} onClick={()=>dialog.current?.close()}>Cancel</Button><Button disabled={busy}>{busy?"Saving…":"Add and use food"}</Button></div></form></dialog>
 </section>;
}
