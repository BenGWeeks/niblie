import { apiError } from "@/lib/access";
import { bridge, camera } from "@/lib/camera";
import {
  homeAssistantConnection,
  homeAssistantRequest,
} from "@/lib/home-assistant";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { device } = await camera(request, (await params).id);
    const response = device.homeAssistantEntityId
      ? await homeAssistantRequest(
          await homeAssistantConnection(device.householdId),
          `/api/camera_proxy/${encodeURIComponent(device.homeAssistantEntityId)}`,
          request.signal,
        )
      : await bridge(
          `/api/frame.jpeg?src=${encodeURIComponent(device.streamKey!)}`,
        );
    return new Response(response.body, {
      headers: {
        "Content-Type": response.headers
          .get("Content-Type")
          ?.startsWith("image/")
          ? response.headers.get("Content-Type")!
          : "image/jpeg",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return apiError(e);
  }
}
