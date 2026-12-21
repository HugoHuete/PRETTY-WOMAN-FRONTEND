import { useEffect, useId, useRef, useState } from "react";
import type { ProductColor } from "./product-types";

function normalizeSearch(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
}

export function ProductColorFilter({ colors, selected, onChange }: {
  colors: ProductColor[] | null | undefined;
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const id = useId();
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const term = normalizeSearch(search);
  const matches = colors?.filter(color =>
    normalizeSearch(color.name).includes(term) || color.hexCode.toLowerCase().includes(term));
  const label = selected.length === 1
    ? colors?.find(color => String(color.id) === selected[0])?.name ?? "1 seleccionado"
    : selected.length > 1 ? `${selected.length} seleccionados` : "Todos";

  useEffect(() => {
    if (!open) return;
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);

  return <div ref={container} className="relative min-w-36 flex-1"
    onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
    onKeyDown={event => {
      if (event.key !== "Escape" || !open) return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    }}>
    <label htmlFor={id} className="mb-1.5 block text-xs font-extrabold text-pw-muted">Colores</label>
    <button ref={trigger} id={id} type="button" aria-label={`Colores: ${label}`} aria-expanded={open}
      aria-controls={open ? `${id}-options` : undefined}
      className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-pw-line bg-pw-surface px-3 text-left text-sm text-pw-ink focus-visible:outline-2 focus-visible:outline-pw-brand"
      onClick={() => { if (!open) setSearch(""); setOpen(!open); }}>
      <span className="truncate">{label}</span>
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 shrink-0 text-pw-muted"
        fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d={open ? "m6 15 6-6 6 6" : "m6 9 6 6 6-6"} />
      </svg>
    </button>
    {open && <div id={`${id}-options`} className="absolute inset-x-0 top-full z-20 mt-1.5 overflow-hidden rounded-xl border border-pw-line bg-pw-surface shadow-lg sm:left-auto sm:w-64">
      <div className="border-b border-pw-line p-2">
        <input type="search" aria-label="Buscar color para filtrar" placeholder="Buscar color…"
          className="min-h-11 w-full min-w-0 rounded-lg border border-pw-line bg-pw-canvas px-3 text-base focus-visible:outline-2 focus-visible:outline-pw-brand"
          value={search} onChange={event => setSearch(event.target.value)} />
      </div>
      <div className="max-h-56 overflow-y-auto overscroll-contain px-2 py-1">
        {colors === undefined && <p role="status" className="p-2 text-sm text-pw-muted">Cargando colores…</p>}
        {colors === null && <p role="status" className="p-2 text-sm text-pw-muted">No se pudieron cargar los colores.</p>}
        {matches?.length === 0 && <p className="p-2 text-sm text-pw-muted">No se encontraron colores.</p>}
        {matches?.map(color => {
          const colorId = String(color.id);
          const checked = selected.includes(colorId);
          return <label key={color.id} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-pw-canvas">
            <input type="checkbox" checked={checked} className="size-4 shrink-0 accent-pw-brand-deep"
              onChange={() => onChange(checked ? selected.filter(value => value !== colorId) : [...selected, colorId])} />
            <span aria-hidden="true" className="size-4 shrink-0 rounded-full border border-pw-line"
              style={{ backgroundColor: color.hexCode }} />
            <span className="min-w-0 break-words">{color.name}</span>
          </label>;
        })}
      </div>
      {selected.length > 0 && <div className="border-t border-pw-line px-2">
        <button type="button" className="min-h-11 rounded-lg px-2 text-sm font-semibold text-pw-ink focus-visible:outline-2 focus-visible:outline-pw-brand"
          onClick={() => { trigger.current?.focus(); onChange([]); }}>Limpiar colores</button>
      </div>}
    </div>}
  </div>;
}
