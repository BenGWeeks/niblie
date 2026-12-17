import { apiError } from "@/lib/access";
import { bridge, camera } from "@/lib/camera";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const device = await camera(request, (await params).id);
    const response = await bridge(
      `/api/frame.jpeg?src=${encodeURIComponent(device.streamKey!)}`,
    );
    return new Response(response.body, {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return apiError(e);
  }
}
