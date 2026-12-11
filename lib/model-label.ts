const SIZE = /^a?\d+(\.\d+)?[bm]$/i; // parameter counts: 550b, a55b, 31b
const ACRONYM = /^(vl|it|r\d*|moe|xl|v\d+)$/i;

export const modelLabel = (id: string) => {
  const [rawProvider = "", rawName = id] = id.includes("/")
    ? id.split("/", 2)
    : ["", id];
  const [rawSlug = "", tier] = rawName.split(":");
  const slug = rawSlug.replace(/(\d)-(\d)/g, "$1.$2");
  const name = slug
    .split("-")
    .filter((part) => part && !SIZE.test(part))
    .map((part) =>
      ACRONYM.test(part)
        ? part.toUpperCase()
        : part.charAt(0).toUpperCase() + part.slice(1),
    )
    .join(" ");
  return { id, provider: rawProvider, name: name || id, free: tier === "free" };
};

// The model picked in the composer goes first; the other configured models stay as the
// automatic fallback. Anything not in config.ts is ignored (the browser can't pick a model)
export const withPreferred = (
  models: readonly string[],
  preferred?: unknown,
) =>
  typeof preferred === "string" && models.includes(preferred)
    ? [preferred, ...models.filter((model) => model !== preferred)]
    : [...models];
