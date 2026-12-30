/** The parts of a long step, one at a time, so that nothing has to be scrolled. */
export default function SubTabs<T extends string>({ label, tabs, value, onChange }: { label: string; tabs: readonly (readonly [T, string])[]; value: T; onChange: (tab: T) => void }) {
  return (
    <nav className="wl-subtabs" role="tablist" aria-label={label}>
      {tabs.map(([id, name]) => <button key={id} type="button" role="tab" aria-selected={value === id} onClick={() => onChange(id)}>{name}</button>)}
    </nav>
  );
}
