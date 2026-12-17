import { describe, expect, test } from "bun:test";
import { matchFrames, coherentReferences, type Example, type Detection } from "./matching";
const vector=(index:number)=>Array.from({length:512},(_,i)=>i===index?1:0);
const detection=(index:number):Detection=>({species:"cat",box:[0,0,100,100],detectionScore:.95,embedding:vector(index)});
const example=(id:string,petId:string,index:number,source:Example["source"]="gallery"):Example=>({id,petId,species:"cat",source,version:"1",embedding:vector(index),detectedSpecies:"cat"});
describe("conservative individual matching",()=>{
 test("requires repeated frames and independent supporting references",()=>{
  const refs=[example("a","cat-a",0),example("b","cat-a",0),example("c","cat-b",1)];
  expect(matchFrames([[detection(0)]],refs).matches).toEqual([]);
  expect(matchFrames([[detection(0)],[detection(0)]],refs).matches[0].petId).toBe("cat-a");
  expect(matchFrames([[detection(0)],[detection(0)]],refs.slice(1)).matches).toEqual([]);
 });
 test("similar cats stay uncertain rather than choosing the nearest arbitrarily",()=>{
  const refs=[example("a","cat-a",0),example("b","cat-a",0),example("c","cat-b",0),example("d","cat-b",0)];
  expect(matchFrames([[detection(0)],[detection(0)]],refs).status).toBe("uncertain");
 });
 test("confirmed moments add useful appearances; revoking them removes that support",()=>{
  const photos=[example("a","cat-a",0),example("b","cat-b",1)];
  const frames=[[detection(2)],[detection(2)]];
  expect(matchFrames(frames,photos).matches).toEqual([]);
  const confirmed=[example("visit-a","cat-a",2,"confirmed-moment"),example("visit-b","cat-a",2,"confirmed-moment")];
  expect(matchFrames(frames,[...photos,...confirmed]).matches[0].petId).toBe("cat-a");
  expect(matchFrames(frames,[...photos,confirmed[0]]).matches).toEqual([]);
 });
 test("multiple samples from one clip cannot masquerade as independent examples",()=>{
  const refs=[example("same-visit","cat-a",0,"confirmed-moment"),example("same-visit","cat-a",0,"confirmed-moment")];
  expect(matchFrames([[detection(0)],[detection(0)]],refs).matches).toEqual([]);
 });
 test("unrelated species and empty views never acquire a cat identity",()=>{
  const refs=[example("a","cat-a",0),example("b","cat-a",0)];
  expect(matchFrames([[],[]],refs).matches).toEqual([]);
  expect(matchFrames([[{...detection(0),species:"horse"}],[{...detection(0),species:"horse"}]],refs).matches).toEqual([]);
 });
});

test("clip labels exclude a passing animal and reject equally ambiguous groups",()=>{
 const main=[example("visit","cat-a",0,"confirmed-moment"),example("visit","cat-a",0,"confirmed-moment"),example("visit","cat-a",0,"confirmed-moment")];
 const passer=[example("visit","cat-a",1,"confirmed-moment"),example("visit","cat-a",1,"confirmed-moment")];
 expect(coherentReferences([...main,...passer])).toHaveLength(3);
 expect(coherentReferences([...main.slice(0,2),...passer])).toEqual([]);
});

test("one reference needs stronger evidence across at least three frames",()=>{
 const refs=[example("portrait","cat-a",0)];
 expect(matchFrames([[detection(0)],[detection(0)]],refs).matches).toEqual([]);
 expect(matchFrames([[detection(0)],[detection(0)],[detection(0)]],refs).matches[0]).toMatchObject({petId:"cat-a",support:1,frames:3});
});

test("invalid zero-feature references are discarded without stalling the worker",()=>{
 const invalid={...example("visit","cat-a",0,"confirmed-moment"),embedding:Array(512).fill(0)};
 expect(coherentReferences([invalid])).toEqual([]);
});
