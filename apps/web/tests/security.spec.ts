import { createHmac, randomUUID } from "node:crypto";
import { test, expect, type APIRequestContext } from "@playwright/test";
import { createClient } from "@libsql/client";
import { mkdir, writeFile, rm, chmod, stat } from "node:fs/promises";
import sharp from "sharp";
import { checkProfileForms } from "./profile-ui-helpers";

const origin = process.env.TEST_BASE_URL ?? "http://localhost:3001";
const password = "local-test-password-strong-2026";
function totp(uri: string) {
  const secret = new URL(uri).searchParams.get("secret")!;
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of secret.replace(/=+$/, "").toUpperCase())
    bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
  const key = Buffer.from(
    (bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)),
  );
  const time = Buffer.alloc(8);
  time.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const digest = createHmac("sha1", key).update(time).digest();
  const offset = digest[digest.length - 1]! & 15;
  return ((digest.readUInt32BE(offset) & 0x7fffffff) % 1000000)
    .toString()
    .padStart(6, "0");
}
async function signup(request: APIRequestContext) {
  const email = `test-${randomUUID()}@example.test`;
  const response = await request.post("/api/auth/sign-up/email", {
    headers: { Origin: origin },
    data: { name: "Test household owner", email, password },
  });
  expect(response.status(), await response.text()).toBe(200);
  return email;
}
async function enroll(request: APIRequestContext) {
  const response = await request.post("/api/auth/two-factor/enable", {
    headers: { Origin: origin },
    data: { password },
  });
  expect(response.status(), await response.text()).toBe(200);
  const enabled = await response.json();
  const verified = await request.post("/api/auth/two-factor/verify-totp", {
    headers: { Origin: origin },
    data: { code: totp(enabled.totpURI) },
  });
  expect(verified.status(), await verified.text()).toBe(200);
  return enabled as { totpURI: string; backupCodes: string[] };
}
test("private endpoints require authentication", async ({ request }) => {
  for (const path of [
    "/api/v1/preferences",
    "/api/v1/recording-settings",
    "/api/v1/recordings/unknown/frames",
    "/api/v1/foods",
    "/api/v1/foods/unknown",
    "/api/v1/foods/unknown/photos/unknown",
    "/api/v1/recordings/unknown",
    "/api/v1/devices/unknown/food",
    "/api/v1/pets",
    "/api/v1/devices",
    "/api/v1/recordings",
    "/api/v1/activity",
    "/api/v1/devices/unknown/snapshot",
    "/api/v1/recordings/unknown/media",
    "/api/v1/pets/unknown",
    "/api/v1/pets/unknown/weights",
    "/api/v1/pets/unknown/references",
    "/api/v1/pets/unknown/references/unknown",
  ])
    expect((await request.get(path)).status()).toBe(401);
});
test("2FA enrollment is required, households are isolated and sign-in requires the second factor", async ({
  playwright, browser,
}) => {
  test.setTimeout(180000);
  const alice = await playwright.request.newContext({ baseURL: origin });
  const bob = await playwright.request.newContext({ baseURL: origin });
  const fresh = await playwright.request.newContext({ baseURL: origin });
  try {
    const email = await signup(alice);
    expect((await alice.get("/api/v1/pets")).status()).toBe(403);
    const keys = await enroll(alice);
    expect((await (await alice.get("/api/v1/preferences")).json()).preferences).toMatchObject({dateFormat:"uk",clock:"24",timeZone:"Europe/London"});
    expect((await alice.put("/api/v1/preferences",{headers:{Origin:origin},data:{dateFormat:"uk",clock:"24",timeZone:"Invalid/Zone"}})).status()).toBe(400);
    expect((await alice.put("/api/v1/preferences",{headers:{Origin:origin},data:{dateFormat:"iso",clock:"12",timeZone:"Europe/Dublin"}})).status()).toBe(200);
    expect((await (await alice.get("/api/v1/preferences")).json()).preferences).toMatchObject({dateFormat:"iso",clock:"12",timeZone:"Europe/Dublin"});

    expect(
      (
        await alice.post("/api/v1/household", {
          headers: { Origin: origin },
          data: { name: "Test Home A" },
        })
      ).status(),
    ).toBe(201);
    const petResponse = await alice.post("/api/v1/pets", {
      headers: { Origin: origin },
      data: { name: "Test Goat", species: "Goat", weightKg: 22 },
    });
    expect(petResponse.status()).toBe(201);
    const { pet } = await petResponse.json();
    expect((await alice.get("/api/v1/pets")).status()).toBe(200);
    expect((await alice.get("/api/v1/activity?days=7")).status()).toBe(200);
    expect((await alice.get("/api/v1/activity?days=999")).status()).toBe(400);
    expect(
      (
        await alice.post("/api/v1/devices", {
          headers: { Origin: origin },
          data: {
            name: "Unpaired camera",
            kind: "camera-feeder",
            streamKey: "another-households-camera",
          },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await alice.post("/api/v1/devices", {
          headers: { Origin: origin },
          data: { name: "Test fountain", kind: "fountain", streamKey: "" },
        })
      ).status(),
    ).toBe(201);
    const bobEmail=await signup(bob);
    const bobKeys=await enroll(bob);
    expect(
      (
        await bob.post("/api/v1/household", {
          headers: { Origin: origin },
          data: { name: "Test Home B" },
        })
      ).status(),
    ).toBe(201);
    expect((await (await bob.get("/api/v1/pets")).json()).pets).toEqual([]);
    expect((await alice.put("/api/v1/recording-settings",{headers:{Origin:origin},data:{motionSensitivity:"low"}})).status()).toBe(200);
    expect((await (await alice.get("/api/v1/recording-settings")).json()).motionSensitivity).toBe("low");
    expect((await (await bob.get("/api/v1/recording-settings")).json()).motionSensitivity).toBe("medium");
    expect((await alice.put("/api/v1/recording-settings",{headers:{Origin:origin},data:{motionSensitivity:"invalid"}})).status()).toBe(400);
    const petPath = `/api/v1/pets/${pet.id}`;
    expect((await alice.patch(petPath,{headers:{Origin:origin},data:{sex:"female"}})).status()).toBe(200);
    expect((await (await alice.get(petPath)).json()).pet.sex).toBe("female");
    expect((await alice.patch(petPath,{headers:{Origin:origin},data:{sex:"invalid"}})).status()).toBe(400);
    expect((await alice.patch(petPath,{headers:{Origin:origin},data:{targetWeightKg:3}})).status()).toBe(200);
    expect((await (await alice.get(petPath)).json()).pet.targetWeightGrams).toBe(3000);
    expect((await alice.patch(petPath,{headers:{Origin:origin},data:{targetWeightKg:-1}})).status()).toBe(400);
    expect((await bob.patch(petPath,{headers:{Origin:origin},data:{targetWeightKg:4}})).status()).toBe(404);
    expect((await alice.patch(petPath,{headers:{Origin:origin},data:{targetWeightKg:null}})).status()).toBe(200);
    expect((await (await alice.get(petPath)).json()).pet.targetWeightGrams).toBeNull();
    const noteResponse=await alice.post(petPath+"/notes",{headers:{Origin:origin},data:{occurredOn:"2026-12-17",body:"General observation"}});
    expect(noteResponse.status()).toBe(201);
    const note=(await (await alice.get(petPath+"/notes")).json()).notes[0];
    const notePath=petPath+"/notes/"+note.id;
    expect((await bob.patch(notePath,{headers:{Origin:origin},data:{occurredOn:"2026-12-17",source:"",body:"Wrong home"}})).status()).toBe(404);
    expect((await bob.delete(notePath,{headers:{Origin:origin}})).status()).toBe(404);
    expect((await alice.patch(notePath,{headers:{Origin:origin},data:{occurredOn:"2026-12-17",source:"Observation",body:"Updated note"}})).status()).toBe(200);
    expect((await (await alice.get(petPath+"/notes")).json()).notes[0].body).toBe("Updated note");
    expect((await alice.delete(notePath,{headers:{Origin:origin}})).status()).toBe(200);
    expect((await (await alice.get(petPath+"/notes")).json()).notes).toEqual([]);
    const foodResponse=await alice.post("/api/v1/foods",{headers:{Origin:origin},data:{name:"Test biscuits",sampleGrams:30,samplePieces:133}});
    expect(foodResponse.status()).toBe(201);
    const food=await foodResponse.json();
    expect(food.calibrationId).toBeTruthy();
    {
    const foodPath=`/api/v1/foods/${food.foodId}`;
    expect((await bob.get(foodPath)).status()).toBe(404);
    expect((await alice.patch(foodPath,{headers:{Origin:origin},data:{}})).status()).toBe(400);
    expect((await bob.patch(foodPath,{headers:{Origin:origin},data:{flavour:"Wrong household"}})).status()).toBe(404);
    expect((await alice.patch(foodPath,{headers:{Origin:origin},data:{flavour:"Chicken",nutrition:{proteinPercent:30,energyKcalPer100g:350,sourceKind:"manual",reviewed:true}}})).status()).toBe(200);
    expect((await (await alice.get(foodPath)).json()).food.nutrition).toMatchObject({proteinPercent:30,energyKcalPer100g:350,reviewed:true});
    expect((await alice.patch(foodPath,{headers:{Origin:origin},data:{nutrition:{proteinPercent:130}}})).status()).toBe(400);
    expect((await alice.patch(foodPath,{headers:{Origin:origin},data:{nutrition:{sourceUrl:"javascript:alert(1)"}}})).status()).toBe(400);
    const packaging=await sharp({create:{width:64,height:64,channels:3,background:"#ece8d9"}}).png().toBuffer();
    const uploaded=await alice.post(foodPath+"/photos",{headers:{Origin:origin},multipart:{role:"label",photo:{name:"synthetic-label.png",mimeType:"image/png",buffer:packaging}}});
    expect(uploaded.status()).toBe(201);
    const photoPath=foodPath+"/photos/"+(await uploaded.json()).id;
    expect((await bob.get(photoPath)).status()).toBe(404);
    expect((await bob.delete(photoPath,{headers:{Origin:origin}})).status()).toBe(404);
    expect(await (await alice.get(photoPath+"?original=1")).body()).toEqual(packaging);
    expect((await alice.get(photoPath)).headers()["content-type"]).toBe("image/webp");
    expect((await alice.post(foodPath+"/photos",{headers:{Origin:origin},multipart:{role:"front",photo:{name:"bad.svg",mimeType:"image/svg+xml",buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>')}}})).status()).toBe(400);
    const cleanupDb=createClient({url:"file:./data/test.db"});
    try{
      const photoId=photoPath.split("/").at(-1)!;
      const metadata=(await cleanupDb.execute({sql:"SELECT filename,original_filename FROM food_photo WHERE id=?",args:[photoId]})).rows[0];
      const directory="./data/test-food-photos",oldMode=(await stat(directory)).mode&0o777;
      try{
        if(process.getuid?.()!==0)await chmod(directory,0o500);
        expect((await alice.delete(photoPath,{headers:{Origin:origin}})).status()).toBe(200);
        expect((await alice.get(photoPath)).status()).toBe(404);
        if(process.getuid?.()!==0)expect(Number((await cleanupDb.execute({sql:"SELECT count(*) AS n FROM food_photo_cleanup WHERE id IN (?,?)",args:["preview:"+photoId,"original:"+photoId]})).rows[0].n)).toBe(2);
      }finally{await chmod(directory,oldMode);}
      await expect.poll(async()=>Boolean(await stat(directory+"/"+metadata.filename).catch(()=>null))).toBe(false);
      await expect.poll(async()=>Boolean(await stat(directory+"/"+metadata.original_filename).catch(()=>null))).toBe(false);
      const disposable=randomUUID(),disposableFood=randomUUID(),disposablePhoto=randomUUID(),preview=disposablePhoto+".webp",original=disposablePhoto+".original.png",person=(await (await alice.get("/api/v1/profile")).json()).id;
      await writeFile(directory+"/"+preview,packaging);await writeFile(directory+"/"+original,packaging);
      await cleanupDb.batch([{sql:"INSERT INTO organization(id,name,slug,created_at) VALUES(?,?,?,?)",args:[disposable,"Cleanup fixture",disposable,Date.now()]},{sql:"INSERT INTO food(id,household_id,name,created_at) VALUES(?,?,?,?)",args:[disposableFood,disposable,"Disposable food",Date.now()]},{sql:"INSERT INTO food_photo(id,household_id,food_id,role,filename,original_filename,original_mime,added_by,created_at) VALUES(?,?,?,?,?,?,?,?,?)",args:[disposablePhoto,disposable,disposableFood,"front",preview,original,"image/png",person,Date.now()]}],"write");
      await cleanupDb.execute({sql:"DELETE FROM organization WHERE id=?",args:[disposable]});
      expect(Number((await cleanupDb.execute({sql:"SELECT count(*) AS n FROM food_photo WHERE id=?",args:[disposablePhoto]})).rows[0].n)).toBe(0);
      await expect.poll(async()=>Boolean(await stat(directory+"/"+preview).catch(()=>null))).toBe(false);await expect.poll(async()=>Boolean(await stat(directory+"/"+original).catch(()=>null))).toBe(false);
    }finally{cleanupDb.close();}
    expect((await alice.post(foodPath+"/extract",{headers:{Origin:origin}})).status()).toBe(400);
    }

    expect((await (await alice.get("/api/v1/foods")).json()).foods[0].calibrations[0]).toMatchObject({sampleGrams:30,samplePieces:133});
    expect((await (await bob.get("/api/v1/foods")).json()).foods).toEqual([]);
    expect((await alice.post("/api/v1/foods",{headers:{Origin:origin},data:{name:"No sample yet"}})).status()).toBe(201);
    expect((await alice.post("/api/v1/foods",{headers:{Origin:origin},data:{name:"Invalid sample",sampleGrams:10}})).status()).toBe(400);


    expect(
      (
        await alice.patch(petPath, {
          headers: { Origin: origin },
          data: { dateOfBirth: "2020-02-30" },
        })
      ).status(),
    ).toBe(400);
    expect(
      (
        await alice.patch(petPath, {
          headers: { Origin: origin },
          data: { dateOfBirth: "2020-02-29" },
        })
      ).status(),
    ).toBe(200);
    expect((await (await alice.get(petPath)).json()).pet.dateOfBirth).toBe(
      "2020-02-29",
    );
    expect(
      (
        await alice.post(petPath + "/weights", {
          headers: { Origin: origin },
          data: { kg: 22.5, measuredAt: "2026-01-01T12:00:00Z" },
        })
      ).status(),
    ).toBe(201);
    expect(
      (await (await alice.get(petPath + "/weights")).json()).weights[0].grams,
    ).toBe(22500);
    expect((await bob.get(petPath + "/weights")).status()).toBe(404);
    expect(
      (
        await bob.post(petPath + "/references", { headers: { Origin: origin } })
      ).status(),
    ).toBe(404);
    expect(
      (
        await alice.post(petPath + "/references", {
          headers: { Origin: origin },
          multipart: {
            photo: {
              name: "bad.jpg",
              mimeType: "image/jpeg",
              buffer: Buffer.from("not a photo"),
            },
          },
        })
      ).status(),
    ).toBe(400);
    const uploaded = await alice.post(petPath + "/references", {
      headers: { Origin: origin },
      multipart: {
        photo: {
          name: "test.png",
          mimeType: "image/png",
          buffer: await sharp({
            create: { width: 4, height: 4, channels: 3, background: "#477b61" },
          })
            .png()
            .toBuffer(),
        },
      },
    });
    expect(uploaded.status(), await uploaded.text()).toBe(201);
    const photoPath = petPath + "/references/" + (await uploaded.json()).id;
    expect((await alice.get(photoPath)).status()).toBe(200);
    expect((await bob.get(photoPath)).status()).toBe(404);
    expect(
      (await alice.delete(photoPath, { headers: { Origin: origin } })).status(),
    ).toBe(200);
    expect(
      (
        await bob.patch(`/api/v1/pets/${pet.id}`, {
          headers: { Origin: origin },
          data: { name: "Not authorized" },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await alice.post("/api/v1/pets", {
          headers: { Origin: "https://untrusted.example" },
          data: { name: "Blocked", species: "Cat" },
        })
      ).status(),
    ).toBe(403);
    const firstFactor = await fresh.post("/api/auth/sign-in/email", {
      headers: { Origin: origin },
      data: { email, password },
    });
    expect(firstFactor.status()).toBe(200);
    expect((await firstFactor.json()).twoFactorRedirect).toBe(true);
    expect((await fresh.get("/api/v1/pets")).status()).toBe(401);
    expect(
      (
        await fresh.post("/api/auth/two-factor/verify-backup-code", {
          headers: { Origin: origin },
          data: { code: keys.backupCodes[0] },
        })
      ).status(),
    ).toBe(200);
    expect((await fresh.get("/api/v1/pets")).status()).toBe(200);
    const synthetic=await browser.newContext({storageState:await alice.storageState()});
    try{await checkProfileForms(await synthetic.newPage(),origin);}finally{await synthetic.close().catch(()=>{});}
    const switched=await browser.newContext({storageState:await alice.storageState()});
    try{
      const page=await switched.newPage();await page.goto(origin+"/app/foods");await expect(page.getByRole("heading",{name:"Test biscuits",exact:true})).toBeVisible();
      await page.evaluate(()=>{Object.defineProperty(window,"privateCacheProbe",{value:true});});
      await page.getByRole("button",{name:"Sign out",exact:true}).click();await page.waitForURL("**/login");await page.waitForLoadState("domcontentloaded");
      expect(await page.evaluate(()=>Object.hasOwn(window,"privateCacheProbe"))).toBe(false);
      await page.getByLabel("Email address",{exact:true}).fill(bobEmail);await page.getByLabel("Password",{exact:true}).fill(password);await page.getByRole("button",{name:"Sign in",exact:true}).click();await page.getByLabel("Authenticator code",{exact:true}).fill(totp(bobKeys.totpURI));await page.getByRole("button",{name:"Verify & continue",exact:true}).click();await page.waitForURL("**/app");
      await page.route("**/api/v1/foods",async route=>{await new Promise(resolve=>setTimeout(resolve,400));await route.continue();});
      await page.getByRole("link",{name:"Food",exact:true}).click();await expect(page.getByRole("heading",{name:"Test biscuits",exact:true})).toHaveCount(0);await expect(page.getByText("No foods yet.",{exact:false})).toBeVisible();
    }finally{await switched.close().catch(()=>{});}
  } finally {
    await alice.dispose();
    await bob.dispose();
    await fresh.dispose();
  }
});
test("the demo is labelled and TV controls accept keyboard focus", async ({
  page,
}) => {
  await page.goto("/demo/tv");
  await expect(
    page.getByText("You’re looking around a sample home.", { exact: false }),
  ).toBeVisible();
  await expect(page.getByRole("link",{name:"Food",exact:true})).toHaveCount(0);
  await page.keyboard.press("ArrowDown");
  await expect(page.locator(":focus")).toHaveCount(1);
  await page.getByRole("button", { name: "Watch The breakfast nook" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText("illustrated demo");
});

test("recordings keep household isolation and serve valid byte ranges", async ({
  playwright,
}) => {
  // Respect the provider's default per-IP sign-up throttling between scenarios.
  await new Promise((resolve) => setTimeout(resolve, 11000));
  test.skip(
    !!process.env.TEST_BASE_URL,
    "Uses only the isolated local test database.",
  );
  const owner = await playwright.request.newContext({ baseURL: origin });
  const visitor = await playwright.request.newContext({ baseURL: origin });
  const sqlite = createClient({ url: "file:./data/test.db" });
  const deviceId = randomUUID(),
    filename = `${randomUUID()}.mp4`;
  const bytes = Buffer.from(Array.from({ length: 256 }, (_, i) => i));
  const file = `./data/test-recordings/${filename}`;
  try {
    await signup(owner);
    await enroll(owner);
    const home = await owner.post("/api/v1/household", {
      headers: { Origin: origin },
      data: { name: "Media owner" },
    });
    const { id: householdId } = await home.json();
    await sqlite.execute({
      sql: "INSERT INTO device (id,household_id,name,kind,enabled,created_at) VALUES (?,?,?,?,?,?)",
      args: [deviceId, householdId, "Fixture camera", "camera", 1, Date.now()],
    });
    await mkdir("./data/test-recordings", { recursive: true });
    await writeFile(file, bytes);
    const metadata = {
      deviceId,
      filename,
      startedAt: new Date().toISOString(),
      durationSeconds: 5,
      source: "local-camera",
    };
    expect(
      (await owner.post("/api/bridge/recordings", { data: metadata })).status(),
    ).toBe(401);
    const ingest = await owner.post("/api/bridge/recordings", {
      headers: { Authorization: "Bearer isolated-test-only-bridge-token-2026" },
      data: metadata,
    });
    expect(ingest.status(), await ingest.text()).toBe(201);
    const { id } = await ingest.json();
    const shared=await owner.get(`/api/v1/recordings/${id}`);
    expect(shared.status()).toBe(200);
    const sharedData=await shared.json();
    expect(sharedData.shareUrl).toBe(`${origin}/moments/${id}`);
    expect(sharedData.recording).not.toHaveProperty("filename");
    const signedOut=await visitor.get(`/moments/${id}`,{maxRedirects:0});
    expect(signedOut.status()).toBe(307);
    expect(signedOut.headers().location).toBe(`/login?next=${encodeURIComponent(`/moments/${id}`)}`);

    expect((await owner.get(`/api/bridge/recording-settings?deviceId=${deviceId}`)).status()).toBe(401);
    expect((await owner.get(`/api/bridge/recording-settings?deviceId=${deviceId}`,{headers:{Authorization:"Bearer isolated-test-only-bridge-token-2026"}})).status()).toBe(200);
    const frames=await owner.get(`/api/v1/recordings/${id}/frames`);
    expect(frames.status()).toBe(200);
    expect((await frames.json()).frames).toHaveLength(6);
    expect((await owner.get(`/api/v1/recordings/${id}/frames?index=6`)).status()).toBe(400);

    const animal = await owner.post("/api/v1/pets", {
      headers: { Origin: origin },
      data: { name: "Fixture cat", species: "Cat" },
    });
    const petId = (await animal.json()).pet.id;
    const secondAnimal = await owner.post("/api/v1/pets", {
      headers: { Origin: origin },
      data: { name: "Second fixture cat", species: "Cat" },
    });
    const secondPetId = (await secondAnimal.json()).pet.id;
    expect((await (await owner.get(`/api/v1/recordings?deviceId=${deviceId}&petId=unidentified`)).json()).recordings).toHaveLength(1);
    const recognitionHeaders={Authorization:"Bearer isolated-test-only-bridge-token-2026"};
    const recognitionPath=`/api/bridge/recognition?deviceId=${deviceId}`;
    expect((await owner.get(recognitionPath)).status()).toBe(401);
    expect((await visitor.get(recognitionPath)).status()).toBe(401);
    expect((await (await owner.get(recognitionPath,{headers:recognitionHeaders})).json()).references).toEqual([]);
    const suggestion={deviceId,recordingId:id,recognition:{model:"rtdetr-v2-r18+pet-reid-small-v1",referenceVersion:"a".repeat(64),status:"matched",matches:[{petId,similarity:.8,margin:.15,support:2,frames:3}],referenceCount:5,maxVisibleAnimals:1,appearanceChecked:true,appearanceModel:"fixture-local-model",reason:"Consistent visual match across sampled frames"}};
    expect((await owner.patch("/api/bridge/recognition",{data:suggestion})).status()).toBe(401);
    expect((await owner.patch("/api/bridge/recognition",{headers:recognitionHeaders,data:{...suggestion,recognition:{...suggestion.recognition,matches:[{...suggestion.recognition.matches[0],petId:randomUUID()}]}}})).status()).toBe(404);
    expect((await owner.patch("/api/bridge/recognition",{headers:recognitionHeaders,data:suggestion})).status()).toBe(200);
    const suggested=(await (await owner.get(`/api/v1/recordings/${id}`)).json()).recording;
    expect(suggested.petIds).toEqual([]);
    expect(suggested.identityReviewedAt).toBeNull();
    expect(suggested.recognition.matches[0].petId).toBe(petId);
    expect((await (await owner.get(`/api/v1/recordings?petId=${petId}`)).json()).recordings).toHaveLength(1);

    expect(
      (
        await (
          await owner.get(
            `/api/v1/recordings?deviceId=${deviceId}&petId=unidentified`,
          )
        ).json()
      ).recordings,
    ).toHaveLength(0);
    const revision="a".repeat(64),olderRevision="b".repeat(64);
    await sqlite.execute({sql:"UPDATE recording SET recognition=? WHERE id=?",args:[JSON.stringify({...suggestion.recognition,referenceVersion:olderRevision}),id]});
    await sqlite.batch(Array.from({length:1001},(_,i)=>({sql:"INSERT INTO recording(id,household_id,device_id,filename,started_at,duration_seconds,source,recognition) VALUES(?,?,?,?,?,?,?,?)",args:[randomUUID(),householdId,deviceId,filename,Date.now()+i+1,5,"animal-camera",JSON.stringify({referenceVersion:revision,status:"uncertain",matches:[]})]})),"write");
    try{
      const pending=(await (await owner.get(recognitionPath+`&revision=${revision}`,{headers:recognitionHeaders})).json()).pending;
      expect(pending.map((r:{id:string})=>r.id)).toEqual([id]);
      expect((await (await owner.get(recognitionPath+`&recordingId=${id}`,{headers:recognitionHeaders})).json()).pending.map((r:{id:string})=>r.id)).toEqual([id]);
    }finally{await sqlite.execute({sql:"DELETE FROM recording WHERE device_id=? AND id<>?",args:[deviceId,id]});}
    await sqlite.execute({sql:"UPDATE recording SET pet_id=?,pet_ids=? WHERE id=?",args:[secondPetId,JSON.stringify([secondPetId]),id]});
    expect((await owner.patch("/api/bridge/recognition",{headers:recognitionHeaders,data:suggestion})).status()).toBe(409);
    expect((await (await owner.get(`/api/v1/recordings?petId=${petId}`)).json()).recordings).toHaveLength(0);
    expect((await (await owner.get(`/api/v1/recordings?petId=${secondPetId}`)).json()).recordings).toHaveLength(1);
    await sqlite.execute({sql:"UPDATE recording SET pet_id=NULL,pet_ids='[]' WHERE id=?",args:[id]});
    expect(
      (
        await owner.patch(`/api/v1/recordings/${id}`, {
          headers: { Origin: origin },
          data: { petId },
        })
      ).status(),
    ).toBe(200);
    expect(
      (await (await owner.get(`/api/v1/recordings?petId=${petId}`)).json())
        .recordings,
    ).toHaveLength(1);
    expect(
      (await (await owner.get("/api/v1/recordings?petId=unidentified")).json())
        .recordings,
    ).toHaveLength(0);
    expect((await owner.patch("/api/bridge/recognition",{headers:recognitionHeaders,data:suggestion})).status()).toBe(409);
    expect((await (await owner.get(recognitionPath,{headers:recognitionHeaders})).json()).references.some((r:{id:string;source:string})=>r.id===id&&r.source==="confirmed-moment")).toBe(true);
    expect((await owner.patch(`/api/v1/recordings/${id}`, {
      headers: { Origin: origin }, data: { petIds: [petId, secondPetId] },
    })).status()).toBe(200);
    const multiAnimal = (await (await owner.get(`/api/v1/recordings?petId=${secondPetId}`)).json()).recordings;
    expect(multiAnimal).toHaveLength(1);
    expect(multiAnimal[0].petIds).toEqual([petId, secondPetId]);
    expect((await owner.patch(`/api/v1/recordings/${id}`,{headers:{Origin:origin},data:{noAnimals:true}})).status()).toBe(200);
    const noAnimals=(await (await owner.get("/api/v1/recordings?petId=no-animals")).json()).recordings;
    expect(noAnimals).toHaveLength(1);
    expect(noAnimals[0]).toMatchObject({petId:null,petIds:[],animalReview:"none"});
    expect((await (await owner.get("/api/v1/recordings?petId=unidentified")).json()).recordings).toHaveLength(0);
    expect((await owner.get(`/api/v1/recordings/${id}/media`)).status()).toBe(200);
    expect((await owner.patch(`/api/v1/recordings/${id}`,{headers:{Origin:origin},data:{noAnimals:true,petIds:[petId]}})).status()).toBe(400);
    expect((await owner.patch(`/api/v1/recordings/${id}`,{headers:{Origin:origin},data:{petIds:[petId,secondPetId]}})).status()).toBe(200);

    expect((await owner.patch(`/api/v1/recordings/${id}`, {
      headers: { Origin: origin }, data: { petIds: [petId, randomUUID()] },
    })).status()).toBe(404);
    expect(
      (
        await owner.patch(`/api/v1/recordings/${id}`, {
          headers: { Origin: origin },
          data: { petId: randomUUID() },
        })
      ).status(),
    ).toBe(404);
    const path = `/api/v1/recordings/${id}/media`;
    expect((await visitor.get(path)).status()).toBe(401);
    await signup(visitor);
    await enroll(visitor);
    await visitor.post("/api/v1/household", {
      headers: { Origin: origin },
      data: { name: "Other home" },
    });
    expect((await visitor.get(path)).status()).toBe(404);
    expect((await visitor.get(`/api/v1/recordings/${id}/frames`)).status()).toBe(404);
    expect((await visitor.get(`/api/v1/recordings/${id}`)).status()).toBe(404);
    expect((await visitor.get(`/api/v1/devices/${deviceId}/food`)).status()).toBe(404);
    const foodResult=await owner.post("/api/v1/foods",{headers:{Origin:origin},data:{name:"Fixture food",sampleGrams:20,samplePieces:88}});
    const food=await foodResult.json();
    const foodPath=`/api/v1/devices/${deviceId}/food`;
    expect((await visitor.put(foodPath,{headers:{Origin:origin},data:{foodId:food.foodId,calibrationId:food.calibrationId}})).status()).toBe(404);
    expect((await owner.put(foodPath,{headers:{Origin:origin},data:{foodId:food.foodId,calibrationId:food.calibrationId}})).status()).toBe(200);
    expect((await (await owner.get(foodPath)).json()).assignments[0]).toMatchObject({foodId:food.foodId,calibrationId:food.calibrationId,endsAt:null});
    expect((await owner.put(foodPath,{headers:{Origin:origin},data:{foodId:food.foodId,calibrationId:randomUUID()}})).status()).toBe(404);
    const calibrationPath=foodPath+"/calibration", sample={foodId:food.foodId,portionCount:1,portionPieces:48};
    expect((await visitor.post(calibrationPath,{headers:{Origin:origin},data:sample})).status()).toBe(404);
    expect((await owner.post(calibrationPath,{headers:{Origin:origin},data:{foodId:food.foodId,portionCount:1}})).status()).toBe(400);
    expect((await owner.post(calibrationPath,{headers:{Origin:origin},data:sample})).status()).toBe(201);
    const calibrated=await (await owner.get(foodPath)).json();
    expect(calibrated.portionCalibrations[0]).toMatchObject({samplePortions:1,samplePieces:48,sampleMilligrams:null});
    expect(calibrated.assignments.find((a:{endsAt:string|null})=>!a.endsAt).portionCalibrationId).toBe(calibrated.portionCalibrations[0].id);
    expect((await owner.put(foodPath,{headers:{Origin:origin},data:{foodId:null,calibrationId:null}})).status()).toBe(200);
    const history=(await (await owner.get(foodPath)).json()).assignments;
    expect(history).toHaveLength(2);
    expect(history[0].endsAt).not.toBeNull();

    expect((await visitor.patch(`/api/v1/devices/${deviceId}`, {headers:{Origin:origin},data:{name:"Wrong household",location:"Other"}})).status()).toBe(404);
    expect((await owner.patch(`/api/v1/devices/${deviceId}`, {headers:{Origin:origin},data:{name:"Fixture camera",location:"Test room",dispense:true}})).status()).toBe(400);

    expect(
      (
        await visitor.patch(`/api/v1/recordings/${id}`, {
          headers: { Origin: origin },
          data: { petId: null },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await (
          await visitor.get(
            `/api/v1/recordings?deviceId=${deviceId}&petId=${petId}`,
          )
        ).json()
      ).recordings,
    ).toHaveLength(0);
    expect(
      (
        await (await visitor.get("/api/v1/activity?days=7")).json()
      ).points.every((p: { clips: number }) => p.clips === 0),
    ).toBe(true);
    expect(
      (await (await owner.get("/api/v1/activity?days=7")).json()).points.reduce(
        (n: number, p: { clips: number }) => n + p.clips,
        0,
      ),
    ).toBe(1);
    const range = await owner.get(path, { headers: { Range: "bytes=0-31" } });
    expect(range.status()).toBe(206);
    expect(range.headers()["content-range"]).toBe("bytes 0-31/256");
    expect(await range.body()).toEqual(bytes.subarray(0, 32));
    const suffix = await owner.get(path, { headers: { Range: "bytes=-16" } });
    expect(suffix.status()).toBe(206);
    expect(await suffix.body()).toEqual(bytes.subarray(240));
    for (const value of [
      "bytes=256-",
      "bytes=-0",
      "bytes=7-3",
      "bytes=0-1,3-4",
      "garbage",
    ])
      expect(
        (await owner.get(path, { headers: { Range: value } })).status(),
      ).toBe(416);
    await rm(file);
    expect((await owner.get(path)).status()).toBe(404);
  } finally {
    await rm(file, { force: true });
    sqlite.close();
    await owner.dispose();
    await visitor.dispose();
  }
});
