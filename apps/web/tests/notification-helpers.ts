import { randomUUID } from "node:crypto";
import type { Client } from "@libsql/client";
import { expect, type APIRequestContext } from "@playwright/test";

export async function checkActivityNotifications(
  owner: APIRequestContext,
  other: APIRequestContext,
  sqlite: Client,
  origin: string,
  home: string,
) {
  const path = "/api/v1/notifications/";
  const headers = { Origin: origin };
  const pet = randomUUID(),
    camera = randomUUID(),
    clip = randomUUID();
  const selected = { petIds: [pet], deviceIds: [camera] };
  const get = async (route: string, user = owner) => {
    const response = await user.get(path + route);
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toContain("no-store");
    return response.json();
  };
  const put = (petIds: string[], deviceIds: string[]) =>
    owner.put(path + "activity", { headers, data: { petIds, deviceIds } });
  const old = (await get("preferences")).preferences;
  const prefs = (quietHours: boolean) =>
    owner.put(path + "preferences", {
      headers,
      data: {
        ...old,
        feedingProblem: false,
        quietHours,
        timeZone: "UTC",
        quietStart: "00:00",
        quietEnd: "23:59",
      },
    });
  const inserted = Date.now();
  await sqlite.execute({
    sql: "insert into pet (id,household_id,name,species,created_at) values (?,?,?,?,?)",
    args: [pet, home, "Pebble", "Cat", inserted],
  });
  await sqlite.execute({
    sql: "insert into device (id,household_id,name,kind,enabled,created_at) values (?,?,?,?,?,?)",
    args: [camera, home, "Fixture porch", "camera", 0, inserted],
  });
  try {
    expect((await prefs(false)).status()).toBe(200);
    expect((await get("phone")).enabled).toBe(false);
    expect((await put([pet], [camera])).status()).toBe(400);
    expect(await get("activity")).toMatchObject({ petIds: [], deviceIds: [] });
    await sqlite.execute({
      sql: "update device set enabled=1 where id=?",
      args: [camera],
    });
    expect(
      (
        await other.put(path + "activity", { headers, data: selected })
      ).status(),
    ).toBe(400);
    expect(
      (
        await owner.put(path + "activity", {
          headers: { Origin: "https://untrusted.invalid" },
          data: selected,
        })
      ).status(),
    ).toBe(403);
    expect((await put([pet, pet], [camera])).status()).toBe(200);
    expect(await get("activity")).toMatchObject(selected);
    const restrict = (data: object) =>
      owner.put(path + "activity", { headers, data });
    expect(
      (
        await restrict({
          ...selected,
          cameraTypes: { [camera]: ["person"], other: ["vehicle"] },
        })
      ).status(),
    ).toBe(400);
    expect(
      (
        await restrict({ ...selected, cameraTypes: { [camera]: ["unknown"] } })
      ).status(),
    ).toBe(400);
    const people = { ...selected, cameraTypes: { [camera]: ["person"] } };
    expect((await restrict(people)).status()).toBe(200);
    // Older clients can edit pets without losing the selected camera categories.
    expect((await put([pet], [camera])).status()).toBe(200);
    expect((await get("activity")).cameraTypes).toEqual(people.cameraTypes);
    expect(
      (
        await restrict({
          ...selected,
          cameraTypes: { [camera]: ["motion", "vehicle", "person", "animal"] },
        })
      ).status(),
    ).toBe(200);
    expect(JSON.stringify(await get("activity", other))).not.toContain(camera);
    expect((await get("recent")).events).toEqual([]);
    // The follow must not notify for footage that predates selection.
    const guess = JSON.stringify({
      status: "matched",
      matches: [{ petId: pet }],
    });
    await sqlite.execute({
      sql: "insert into recording(id,household_id,device_id,filename,started_at,source,duration_seconds,recognition) values (?,?,?,?,?,?,?,?)",
      args: [
        clip,
        home,
        camera,
        clip + ".mp4",
        inserted - 60000,
        "animal-camera",
        5,
        guess,
      ],
    });
    expect((await get("recent")).events).toEqual([]);
    const at = Date.now();
    await sqlite.execute({
      sql: "update recording set started_at=? where id=?",
      args: [at, clip],
    });
    const event = {
      id: clip,
      deviceId: camera,
      deviceName: "Fixture porch",
      durationSeconds: 5,
      startedAt: new Date(at).toISOString(),
      petNames: ["Pebble"],
      suggested: true,
    };
    expect((await get("recent")).events).toEqual([event]);
    expect((await get("recent", other)).events).toEqual([]);
    const phone = await get("phone");
    expect(phone).toMatchObject({
      scope: expect.stringMatching(/^[a-f0-9]{32}$/),
      enabled: true,
      quiet: false,
      events: [
        { id: expect.stringMatching(/^[a-f0-9]{32}$/), kind: "activity", at },
      ],
    });
    expect(phone.events[0].tap).toMatch(/^[0-9a-f]{32}$/);
    const open = "recent?tap=" + phone.events[0].tap;
    expect((await get(open)).event).toEqual(event);
    expect((await get(open, other)).event).toBeNull();
    expect((await get("recent?tap=" + phone.events[0].id)).event).toBeNull();
    expect((await owner.get(path + "recent?tap=invalid")).status()).toBe(400);
    expect(JSON.stringify(phone)).not.toContain("Pebble");
    expect(JSON.stringify(phone)).not.toContain(clip);
    expect((await get("phone", other)).scope).not.toBe(phone.scope);
    const hour = new Date().getUTCHours();
    const quiet =
      hour === 23
        ? { quietStart: "22:00", quietEnd: "01:00" }
        : { quietStart: "00:00", quietEnd: "23:59" };
    expect(
      (
        await owner.put(path + "preferences", {
          headers,
          data: { ...old, timeZone: "UTC", quietHours: true, ...quiet },
        })
      ).status(),
    ).toBe(200);
    expect(await get("phone")).toMatchObject({ quiet: true, events: [] });
    expect((await get("recent")).events).toEqual([event]);
    // A corrected label immediately changes which follows match the clip.
    await sqlite.execute({
      sql: "update recording set identity_reviewed_at=?,animal_review='none' where id=?",
      args: [Date.now(), clip],
    });
    expect((await get("recent")).events).toEqual([
      { ...event, petNames: [], suggested: false },
    ]);
    expect((await put([pet], [])).status()).toBe(200);
    expect((await get("recent")).events).toEqual([]);
    expect((await get(open)).event).toBeNull();
    await sqlite.execute({
      sql: "update recording set pet_id=?,animal_review='animals' where id=?",
      args: [pet, clip],
    });
    expect((await get("recent")).events).toEqual([
      { ...event, suggested: false },
    ]);
    expect((await put([], [])).status()).toBe(200);
    expect((await get("recent")).events).toEqual([]);
  } finally {
    await owner.put(path + "preferences", { headers, data: old });
    await sqlite.execute({
      sql: "delete from recording where id=?",
      args: [clip],
    });
    await sqlite.execute({
      sql: "delete from device where id=?",
      args: [camera],
    });
    await sqlite.execute({ sql: "delete from pet where id=?", args: [pet] });
  }
}
