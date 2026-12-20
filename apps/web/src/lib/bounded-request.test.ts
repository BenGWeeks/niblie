import { test, expect } from "bun:test";
import { boundedFormData } from "./bounded-request";
test("multipart uploads without a declared length are byte-limited before parsing", async () => {
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(8));
      controller.enqueue(new Uint8Array(8));
    },
    cancel() {
      cancelled = true;
    },
  });
  const request = new Request("http://localhost/upload", {
    method: "POST",
    headers: { "Content-Type": "multipart/form-data; boundary=test" },
    body: stream,
  });
  await expect(boundedFormData(request, 12)).rejects.toMatchObject({
    status: 413,
  });
  expect(cancelled).toBe(true);
});
test("valid bounded multipart data retains the original file bytes", async () => {
  const form = new FormData();
  form.set("role", "front");
  form.set("photo", new Blob([new Uint8Array([1, 2, 3])]), "example.png");
  const parsed = await boundedFormData(
    new Request("http://localhost/upload", { method: "POST", body: form }),
    4096,
  );
  expect(parsed.get("role")).toBe("front");
  expect(
    new Uint8Array(await (parsed.get("photo") as File).arrayBuffer()),
  ).toEqual(new Uint8Array([1, 2, 3]));
});
test("declared oversized uploads are rejected without reading the stream", async () => {
  let read = false;
  const request = new Request("http://localhost/upload", {
    method: "POST",
    headers: { "Content-Length": "100" },
  });
  Object.defineProperty(request, "body", {
    get() {
      read = true;
      throw Error("Body should not be read");
    },
  });
  await expect(boundedFormData(request, 10)).rejects.toMatchObject({
    status: 413,
  });
  expect(read).toBe(false);
});
