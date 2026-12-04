export function PaletteChips<Id extends string>({ label, choices, selected, onToggle }: {
  label: string;
  choices: readonly { id: Id; label: string }[];
  selected: readonly Id[];
  onToggle: (id: Id) => void;
}) {
  return <div className="selected-theme-palettes" role="group" aria-label={label}>
    {choices.map(item => {
      const active = selected.includes(item.id);
      return <button key={item.id} type="button" className={`chip ${active ? "on" : ""}`}
        aria-pressed={active} onClick={() => onToggle(item.id)}>{item.label}</button>;
    })}
  </div>;
}
