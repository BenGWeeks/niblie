import { HttpError } from "./http-error";
/** Bound streamed multipart bytes before the platform parser allocates the body. */
export async function boundedFormData(
  request: Request,
  maximum: number,
): Promise<FormData> {
  const length = request.headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > maximum))
    throw new HttpError(413, "Photo upload is too large.");
  if (!request.body) throw new HttpError(400, "Choose a packaging photo.");
  const reader = request.body.getReader(),
    chunks: BlobPart[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maximum) {
        await reader.cancel().catch(() => {});
        throw new HttpError(413, "Photo upload is too large.");
      }
      const copy = new ArrayBuffer(value.byteLength);
      new Uint8Array(copy).set(value);
      chunks.push(copy);
    }
  } finally {
    reader.releaseLock();
  }
  try {
    return await new Response(new Blob(chunks), {
      headers: { "Content-Type": request.headers.get("content-type") ?? "" },
    }).formData();
  } catch {
    throw new HttpError(400, "Choose a valid multipart photo upload.");
  }
}
