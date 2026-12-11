import { loadPeople } from "../../../lib/privacy/aliases.ts";
import { isAllowedRequestContext } from "../request-context.ts";

export const runtime = "nodejs";

export async function GET(req: Request) {
  if (!isAllowedRequestContext(req)) {
    return Response.json(
      { error: "Cross-origin requests are not allowed." },
      { status: 403 },
    );
  }

  const { all } = await loadPeople(req.signal);
  return Response.json(
    Object.fromEntries(all.map(({ alias, email }) => [alias, email])),
  );
}
