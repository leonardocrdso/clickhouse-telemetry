import { drilldownRequest } from "../../../lib/drilldown/schema.ts";
import {
  defaultPeopleLoader,
  emailOfAlias,
} from "../../../lib/tools/people.ts";
import type { People } from "../../../lib/privacy/aliases.ts";
import { userProfile, userSummaries } from "../../../lib/queries/users.ts";
import { isAllowedRequestContext } from "../request-context.ts";

export const runtime = "nodejs";

const emailOfReference = (reference: string, people: People): string => {
  const email = reference.trim().toLowerCase();
  const known = people.all.some((person) => person.email === email);
  return known ? email : emailOfAlias(reference.trim(), people);
};

const notFound = (error: unknown) =>
  Response.json(
    { error: error instanceof Error ? error.message : String(error) },
    { status: 404 },
  );

export async function POST(req: Request) {
  if (!isAllowedRequestContext(req)) {
    return Response.json(
      { error: "Cross-origin requests are not allowed." },
      { status: 403 },
    );
  }

  const parsed = drilldownRequest.safeParse(await req.json());
  if (!parsed.success)
    return Response.json({ error: parsed.error.message }, { status: 400 });

  const input = parsed.data;
  const signal = req.signal;
  const people = await defaultPeopleLoader(signal);
  try {
    if (input.kind === "users") {
      const { user } = input.filters;
      const filters = user
        ? { ...input.filters, user: emailOfReference(user, people) }
        : input.filters;
      const result = await userSummaries(filters, signal);
      return Response.json({ kind: "users", ...result });
    }
    const profile = await userProfile(
      emailOfReference(input.user, people),
      undefined,
      signal,
    );
    return Response.json({ kind: "user", ...profile });
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.startsWith("pessoa não encontrada")
    )
      return notFound(error);
    throw error;
  }
}
