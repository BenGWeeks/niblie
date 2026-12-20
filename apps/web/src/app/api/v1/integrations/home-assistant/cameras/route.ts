import { apiError, household, requireAdmin } from "@/lib/access";
import { cameraDirectory, homeAssistantConnection } from "@/lib/home-assistant";
export async function GET(request: Request) {
  try {
    const ctx = await household(request.headers);
    requireAdmin(ctx.role);
    const directory = await cameraDirectory(
      await homeAssistantConnection(ctx.householdId),
    );
    return Response.json(directory, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return apiError(e);
  }
}
