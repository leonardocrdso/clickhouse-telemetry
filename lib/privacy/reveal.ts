const ALIAS_PATTERN = /\bu-[0-9a-f]{8}\b/g;

export const revealAliases = (
  text: string,
  emailByAlias: Record<string, string>,
): string =>
  text.replace(ALIAS_PATTERN, (alias) => emailByAlias[alias] ?? alias);
