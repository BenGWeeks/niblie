/** Only replay transient, stateless inference requests. Do not retry writes. */
export async function inferenceRequest(
  url: URL,
  options: RequestInit,
  timeoutMs: number,
) {
  const signal = AbortSignal.timeout(timeoutMs);
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, { ...options, signal });
    if (attempt === 2 || ![429, 502, 503, 504].includes(response.status))
      return response;
    await response.body?.cancel();
    await Bun.sleep(500 * 4 ** attempt + Math.random() * 200);
  }
}
