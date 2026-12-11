import envVar from "env-var";

export const parseEnv = (source: Record<string, string | undefined>) => {
  const env = envVar.from(source);
  const problems: string[] = [];

  const read = <T>(name: string, get: () => T): T => {
    try {
      return get();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      problems.push(`  - ${name}: ${message.replace(/^env-var: /, "")}`);
      return undefined as T;
    }
  };

  const required = (name: string) =>
    read(name, () => env.get(name).required().asString());

  const parsed = {
    ANTHROPIC_API_KEY: required("ANTHROPIC_API_KEY"),
    ANTHROPIC_BASE_URL: read("ANTHROPIC_BASE_URL", () =>
      env
        .get("ANTHROPIC_BASE_URL")
        .example("https://litellm.interno/v1")
        .asUrlString()
        ?.replace(/\/$/, ""),
    ),
    CLICKHOUSE_URL: read("CLICKHOUSE_URL", () =>
      env
        .get("CLICKHOUSE_URL")
        .required()
        .example("http://clickhouse.interno:8123")
        .asUrlString()
        .replace(/\/$/, ""),
    ),
    CLICKHOUSE_USER: required("CLICKHOUSE_USER"),
    CLICKHOUSE_PASSWORD: required("CLICKHOUSE_PASSWORD"),
    PSEUDONYM_SECRET: required("PSEUDONYM_SECRET"),
  };

  if (problems.length) {
    throw new Error(
      `Invalid .env (copy .env.example to .env and fill it in; see README.md):\n${problems.join("\n")}`,
    );
  }
  return parsed;
};

export type Env = ReturnType<typeof parseEnv>;

let cached: Env | undefined;

export const getEnv = (): Env => (cached ??= parseEnv(process.env));
