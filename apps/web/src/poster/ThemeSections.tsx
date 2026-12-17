import { useId, type ReactNode } from "react";
import type { THEME_GROUPS } from "./styles";

type Group = typeof THEME_GROUPS[number];

export function ThemeSections({ groups, children, aiStatus }: {
  groups: Group[];
  children: (group: Group) => ReactNode;
  aiStatus?: ReactNode;
}) {
  const id = useId();
  const maps = groups.find(group => group.id === "procedural");
  const illustrations = groups.filter(group => group.id !== "procedural");

  return <div className="theme-sections">
    {maps && <section aria-labelledby={`${id}-maps`}>
      <h3 id={`${id}-maps`}>{maps.label}</h3>
      <p className="muted">Drawn directly from your GPS track and map data, with varying title layouts. Map prints don’t count toward your monthly limit.</p>
      {children(maps)}
    </section>}
    {illustrations.length > 0 && <section aria-labelledby={`${id}-ai`}>
      <h3 id={`${id}-ai`}>AI illustrations</h3>
      <p className="muted">AI interprets your route, so map details may vary. Each illustration counts toward your monthly limit.</p>
      {aiStatus}
      <div className="theme-illustration-groups">
        {illustrations.map(group => <div key={group.id} role="group" aria-labelledby={`${id}-${group.id}`}>
          <h4 className="subheading" id={`${id}-${group.id}`}>{group.label}</h4>
          {children(group)}
        </div>)}
      </div>
    </section>}
  </div>;
}
