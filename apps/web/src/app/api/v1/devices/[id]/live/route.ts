import { apiError, HttpError, sameOrigin } from "@/lib/access";
import { bridge, camera } from "@/lib/camera";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    sameOrigin(request);
    const { device } = await camera(request, (await params).id);
    if (!device.streamKey) throw new HttpError(404, "Live stream unavailable.");
    const offer = await request.text();
    if (offer.length > 65536 || !offer.startsWith("v=0"))
      throw new HttpError(400, "Invalid video negotiation.");
    const response = await bridge(
      `/api/webrtc?src=${encodeURIComponent(device.streamKey)}`,
      {
        method: "POST",
        signal: request.signal,
        headers: { "Content-Type": "application/sdp" },
        body: offer,
      },
    );
    return new Response(response.body, {
      headers: {
        "Content-Type": "application/sdp",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    return apiError(e);
  }
}
