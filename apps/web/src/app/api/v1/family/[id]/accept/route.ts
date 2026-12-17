import { apiError, identity, sameOrigin } from "@/lib/access";
import { auth } from "@/lib/auth";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    sameOrigin(request);
    await identity(request.headers);
    await auth.api.acceptInvitation({
      headers: request.headers,
      body: { invitationId: (await params).id },
    });
    return Response.json({ joined: true });
  } catch (error) {
    return apiError(error);
  }
}
