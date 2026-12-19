import { apiError, HttpError, sameOrigin } from "@/lib/access";
import { bridge, camera } from "@/lib/camera";
import { createHlsRelay } from "@/lib/hls-relay";

const relay = createHlsRelay(bridge);

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; file: string }> },
) {
  try {
    sameOrigin(request);
    const { id, file } = await params;
    const { device, viewer } = await camera(request, id);
    if (!device.streamKey) throw new HttpError(404, "Live stream unavailable.");
    return await relay(request, file, {
      deviceId: device.id,
      householdId: device.householdId,
      viewer,
      streamKey: device.streamKey,
    });
  } catch (error) {
    return apiError(error);
  }
}
