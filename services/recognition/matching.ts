export type Detection = {species:string;box:number[];detectionScore:number;embedding:number[]};
export type Reference = {id:string;petId:string;species:string;source:"gallery"|"confirmed-moment";version:string;filename?:string;durationSeconds?:number};
export type Example = Reference & {embedding:number[];detectedSpecies:string;frameIndex?:number};
export type IdentityResult = {model:string;status:"matched"|"uncertain";matches:{petId:string;similarity:number;margin:number;support:number;frames:number}[];referenceCount:number;maxVisibleAnimals:number;reason:string};
export const modelVersion="rtdetr-v2-r18+pet-reid-small-v1";
export function cosine(a:number[],b:number[]){if(a.length!==b.length||a.length!==512)return -1;return a.reduce((sum,x,i)=>sum+x*b[i],0);}
export function compatible(a:string,b:string){const norm=(x:string)=>x.toLowerCase().includes("goat")?"sheep":["cat","dog"].includes(x.toLowerCase())?"small-pet":x.toLowerCase();return norm(a)===norm(b);}
export function matchFrames(frames:Detection[][],references:Example[],options:{minimumSimilarity?:number;minimumMargin?:number;minimumSupport?:number;minimumFrames?:number}={}):IdentityResult {
 const minimumSimilarity=options.minimumSimilarity??0.5,minimumMargin=options.minimumMargin??0.08,minimumSupport=options.minimumSupport??2,minimumFrames=options.minimumFrames??2;
 const candidates=new Map<string,{similarity:number;margin:number;support:number;frames:Set<number>}>();
 frames.forEach((detections,index)=>{for(const detection of detections){
  const scored=references.filter(r=>compatible(r.detectedSpecies,detection.species)).map(r=>({petId:r.petId,id:r.id,score:cosine(detection.embedding,r.embedding)})).sort((a,b)=>b.score-a.score);
  const winner=scored[0];if(!winner)continue;
  const runner=scored.find(r=>r.petId!==winner.petId), margin=winner.score-(runner?.score??0);
  const support=new Set(scored.filter(r=>r.petId===winner.petId&&r.score>=minimumSimilarity).map(r=>r.id)).size;
  if(winner.score<minimumSimilarity||margin<minimumMargin||support<1)continue;
  const previous=candidates.get(winner.petId);if(previous){previous.frames.add(index);previous.similarity=Math.min(previous.similarity,winner.score);previous.margin=Math.min(previous.margin,margin);previous.support=Math.min(previous.support,support);}else candidates.set(winner.petId,{similarity:winner.score,margin,support,frames:new Set([index])});
 }});
 const matches=[...candidates].filter(([,c])=>(c.support>=minimumSupport&&c.frames.size>=minimumFrames)||(c.support>=1&&c.frames.size>=Math.max(3,minimumFrames)&&c.similarity>=Math.max(0.55,minimumSimilarity)&&c.margin>=Math.max(0.08,minimumMargin))).map(([petId,c])=>({petId,similarity:Number(c.similarity.toFixed(4)),margin:Number(c.margin.toFixed(4)),support:c.support,frames:c.frames.size}));
 return {model:modelVersion,status:matches.length?"matched":"uncertain",matches,referenceCount:references.length,maxVisibleAnimals:Math.max(0,...frames.map(f=>f.length)),reason:!references.length?"No usable approved references":matches.length?"Consistent visual match across sampled frames":"Insufficient visual similarity, separation or repeated evidence"};
}
/** A clip-level label must not label every passing animal frame automatically. */
export function coherentReferences(examples:Example[]):Example[] {
 const groups=new Map<string,Example[]>(),result=examples.filter(e=>e.source==="gallery");
 for(const e of examples.filter(e=>e.source==="confirmed-moment")){const key=e.id+":"+e.petId;groups.set(key,[...(groups.get(key)??[]),e]);}
 for(const group of groups.values()){
  const remaining=new Set(group),clusters:Example[][]=[];
  while(remaining.size){const seed=[...remaining][0],cluster=[...remaining].filter(e=>e===seed||cosine(seed.embedding,e.embedding)>=0.7);for(const e of cluster)remaining.delete(e);clusters.push(cluster);}
  clusters.sort((a,b)=>b.length-a.length);
  if(clusters[0]?.length>=2&&clusters[0].length>(clusters[1]?.length??0))result.push(...clusters[0]);
 }
 return result;
}
