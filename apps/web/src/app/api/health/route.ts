export function GET() {
  return Response.json(
    { app: "Niblie", apiVersion: 1 },
    { headers: { "Cache-Control": "no-store" } },
  );
}
