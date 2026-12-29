import { IconShield } from "./Icons";

interface PlaceholderTabProps {
  title: string;
  description: string;
  plannedItems: string[];
}

export function PlaceholderTab({
  title,
  description,
  plannedItems,
}: PlaceholderTabProps) {
  return (
    <section
      className="border rounded-[2px] p-6 max-w-2xl space-y-4"
      style={{
        borderColor: "var(--border-subtle)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
      <div className="flex items-center gap-2.5">
        <IconShield className="w-4 h-4 text-[var(--accent-cyan)]" />
        <span className="font-mono-tech text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
          Not built in this phase
        </span>
      </div>
      <div className="space-y-1.5">
        <h1 className="text-xl font-semibold text-[var(--text-primary)]">
          {title}
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">{description}</p>
      </div>
      <ul
        className="border-t pt-3 space-y-1.5 text-xs font-mono-tech text-[var(--text-secondary)]"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        {plannedItems.map((item) => (
          <li key={item} className="flex items-start gap-2">
            <span className="text-[var(--accent-cyan)]">-</span>
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
