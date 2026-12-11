export const createFormatters = (intl: string) => {
  const compact = new Intl.NumberFormat(intl, {
    notation: "compact",
    maximumFractionDigits: 1,
  });
  const number = new Intl.NumberFormat(intl, { maximumFractionDigits: 2 });
  const usd = new Intl.NumberFormat(intl, {
    style: "currency",
    currency: "USD",
  });

  return {
    compact: (value: number) => compact.format(value),
    number: (value: number) => number.format(value),
    usd: (value: number) => usd.format(value),
    hours: (value: number) => `${number.format(value)} h`,
    bytes: (bytes: number) => {
      const units = ["B", "KB", "MB", "GB", "TB"];
      let value = bytes;
      let unit = 0;
      while (value >= 1024 && unit < units.length - 1) {
        value /= 1024;
        unit++;
      }
      return `${number.format(value)} ${units[unit]}`;
    },
  };
};

export type Formatters = ReturnType<typeof createFormatters>;

export const chartColor = (index: number) => `var(--chart-${(index % 5) + 1})`;

export const shortLabel = (value: unknown) => {
  const label = String(value);
  return label.length > 18 ? `${label.slice(0, 17)}…` : label;
};
