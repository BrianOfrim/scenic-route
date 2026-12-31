import { useId, useState, type ReactNode } from "react";

export function ComposerLoading({ children }: { children: string }) {
  return (
    <p role="status" className="muted feature-query-block">
      <span className="spinner" aria-hidden="true" />
      {children}
    </p>
  );
}

function SectionTitle({ title, beta }: { title: string; beta?: boolean }) {
  return (
    <>
      {title}
      {beta ? <span className="beta-mark">Beta</span> : null}
    </>
  );
}

export function PosterSection({
  title,
  accordion,
  children,
  className = "",
  hint,
  open,
  busy,
  showTitle = true,
  beta = false,
}: {
  title: string;
  accordion: boolean;
  children: ReactNode;
  className?: string;
  hint?: ReactNode;
  open?: boolean;
  busy?: boolean;
  showTitle?: boolean;
  beta?: boolean;
}) {
  const [expanded, setExpanded] = useState(Boolean(open));
  if (accordion) {
    return (
      <div
        className={`panel-block ${className}`.trim()}
        aria-busy={busy || undefined}
      >
        <details
          className="poster-section-details"
          open={expanded}
          onToggle={(event) => setExpanded(event.currentTarget.open)}
        >
          <summary>
            <span className="eyebrow">
              <SectionTitle title={title} beta={beta} />
            </span>
            {hint}
          </summary>
          {children}
        </details>
      </div>
    );
  }
  return (
    <div
      className={`panel-block ${className}`.trim()}
      aria-busy={busy || undefined}
    >
      {showTitle ? (
        hint ? (
          <div className="eyebrow-row">
            <div className="eyebrow">
              <SectionTitle title={title} beta={beta} />
            </div>
            {hint}
          </div>
        ) : (
          <div className="eyebrow">
            <SectionTitle title={title} beta={beta} />
          </div>
        )
      ) : (
        hint
      )}
      {children}
    </div>
  );
}

export function ThemeChoiceCard({
  label,
  selected,
  disabled,
  onToggle,
  children,
}: {
  label: string;
  selected: boolean;
  disabled?: boolean;
  onToggle: () => void;
  children?: ReactNode;
}) {
  const id = useId();
  const expanded = selected && !!children;
  return (
    <div
      className={`theme-choice-card${selected ? " is-selected" : ""}${expanded ? " is-expanded" : ""}`}
    >
      <button
        type="button"
        className="theme-choice-card-header"
        disabled={disabled}
        aria-pressed={selected}
        aria-expanded={children ? expanded : undefined}
        aria-controls={expanded ? id : undefined}
        onClick={onToggle}
      >
        <span>{label}</span>
        <span aria-hidden="true">{selected ? "✓" : "+"}</span>
      </button>
      {expanded && (
        <div id={id} className="theme-choice-card-body">
          {children}
        </div>
      )}
    </div>
  );
}

export function AISelectionCount({
  count,
  limit,
}: {
  count: number;
  limit: number;
}) {
  return (
    <p>
      {count}
      {Number.isFinite(limit) ? ` of ${limit}` : ""} AI{" "}
      {count === 1 && !Number.isFinite(limit) ? "selection" : "selections"}
    </p>
  );
}

export function generateImageLabel(sheetMode: boolean, count: number) {
  return `${sheetMode ? "Create" : "Generate"} ${count > 1 ? count + " images" : "image"}`;
}
