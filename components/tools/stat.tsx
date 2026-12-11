export const Stat = ({ label, value }: { label: string; value: string }) => (
  <div className="bg-muted/50 rounded-md p-2">
    <p className="text-muted-foreground text-[11px]">{label}</p>
    <p className="text-sm font-semibold">{value}</p>
  </div>
);
