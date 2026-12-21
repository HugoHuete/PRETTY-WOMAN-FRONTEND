import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import type { RequestFn } from "./product-images-api";

import type { ProductColor as Color } from "./product-types";
type ColorDraft = Omit<Color, "id"> & { id?: number };

const path = "/api/v1/products/colors";
const button = "inline-flex min-h-11 items-center justify-center rounded-lg border border-pw-line bg-pw-surface px-3 text-sm font-bold hover:bg-pw-canvas focus-visible:outline-2 focus-visible:outline-pw-brand disabled:opacity-50";
const primary = "inline-flex min-h-11 items-center justify-center rounded-lg bg-pw-ink px-4 text-sm font-bold text-pw-surface hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pw-brand disabled:opacity-50";
const input = "min-h-11 w-full min-w-0 rounded-lg border border-pw-line bg-pw-surface px-3 text-base focus-visible:outline-2 focus-visible:outline-pw-brand";

function searchKey(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

export function ColorsEditor({ request, onSaved }: { request: RequestFn; onSaved?: (color: Color) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const loadVersion = useRef(0);
  const editInput = useRef<HTMLInputElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [colors, setColors] = useState<Color[] | null>(null);
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState<ColorDraft | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const term = searchKey(search);
  const results = colors?.filter(color => searchKey(color.name).includes(term) ||
    color.hexCode.toLowerCase().includes(term)).toSorted((a, b) => a.name.localeCompare(b.name, "es"));
  const validHex = /^#[0-9a-f]{6}$/i.test(draft?.hexCode.trim() ?? "");

  const editing = draft !== null;
  useLayoutEffect(() => {
    if (!dialog.current?.open) return;
    (editing ? editInput.current : title.current)?.focus();
  }, [editing]);

  async function open() {
    const version = ++loadVersion.current;
    setColors(null);
    setSearch("");
    setDraft(null);
    setError("");
    setNotice("");
    dialog.current?.showModal();
    title.current?.focus();
    try {
      const response = await request(path);
      if (!response.ok) throw new Error();
      const items = await response.json() as Color[];
      if (version === loadVersion.current) setColors(items);
    } catch {
      if (version === loadVersion.current) setError("No se pudieron cargar los colores. Cierra el modal y vuelve a abrirlo para reintentar.");
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || busy) return;
    const name = draft.name.trim();
    if (!name || !validHex) {
      setError("Escribe un nombre y un hexadecimal con el formato #RRGGBB.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const creating = draft.id == null;
      const response = await request(creating ? path : `${path}/${draft.id}`, {
        method: creating ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, hexCode: draft.hexCode.trim() }),
      });
      if (!response.ok) {
        const problem = await response.json().catch(() => null) as { detail?: string } | null;
        throw new Error(problem?.detail ?? "No se pudo guardar el color.");
      }
      const updated = await response.json() as Color;
      setColors(current => [...(current ?? []).filter(color => color.id !== updated.id), updated]);
      onSaved?.(updated);
      setSearch("");
      setDraft(null);
      setNotice(`${updated.name} se guardó correctamente.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo guardar el color.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button type="button" aria-label="Colores" title="Colores"
      className={button + " w-11 shrink-0 px-0 lg:w-auto lg:px-3"} onClick={() => void open()}>
      <span className="hidden lg:inline">Colores</span>
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 lg:hidden" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1.5-3.3 1.5 1.5 0 0 1 1.1-2.5H18a3 3 0 0 0 3-3C21 7.1 17 3 12 3Z" />
        <path d="M7.5 11h.01M10 7.5h.01M14 7.5h.01M17 10h.01" strokeWidth="2.5" />
      </svg>
    </button>
    <dialog ref={dialog} aria-labelledby="colors-editor-title" onCancel={event => { if (busy) event.preventDefault(); }}
      className="m-auto max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-lg flex-col overflow-hidden rounded-2xl bg-pw-surface text-pw-ink shadow-2xl backdrop:bg-black/50 open:flex">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-pw-line px-4 py-3 sm:px-5">
        <h2 ref={title} tabIndex={-1} id="colors-editor-title" className="text-xl font-extrabold">
          {draft ? (draft.id == null ? "Nuevo color" : "Editar color") : "Colores"}
        </h2>
        <button type="button" className="grid size-11 shrink-0 place-items-center rounded-lg text-pw-muted hover:bg-pw-canvas hover:text-pw-ink focus-visible:outline-2 focus-visible:outline-pw-brand disabled:opacity-50"
          aria-label="Cerrar" disabled={busy} onClick={() => dialog.current?.close()}>
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <path d="m6 6 12 12M18 6 6 18" />
          </svg>
        </button>
      </header>
      {draft ? <form className="flex min-h-0 flex-col" onSubmit={save}>
        <div className="min-h-0 space-y-4 overflow-y-auto p-4 sm:p-5">
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_7.5rem] sm:items-stretch">
            <div className="min-w-0 space-y-3">
              <label className="grid gap-1 text-sm font-semibold">Nombre
                <input ref={editInput} className={input} value={draft.name} placeholder="Ej. Marfil"
                  required maxLength={50} disabled={busy} onChange={event => setDraft({ ...draft, name: event.target.value })} />
              </label>
              <label className="grid gap-1 text-sm font-semibold">Hexadecimal
                <input className={input + " font-mono"} value={draft.hexCode} placeholder="#RRGGBB" required
                  spellCheck={false} autoCapitalize="characters" disabled={busy}
                  onChange={event => setDraft({ ...draft, hexCode: event.target.value })} />
              </label>
            </div>
            <figure className="flex min-w-0 flex-col gap-1 sm:h-full">
              <figcaption className="text-sm font-semibold">Vista previa</figcaption>
              <div aria-hidden="true" className="min-h-12 grow rounded-lg border border-pw-line bg-pw-canvas"
                style={{ backgroundColor: validHex ? draft.hexCode.trim() : undefined }} />
            </figure>
          </div>
          {draft.id != null && <p className="text-sm text-pw-muted">El cambio se aplica a todas las presentaciones que usan este color.</p>}
          {error && <p role="alert" className="break-words rounded-lg border border-pw-line bg-pw-brand-soft px-3 py-2 text-sm font-semibold">{error}</p>}
        </div>
        <footer className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-pw-line bg-pw-canvas px-4 py-3 sm:px-5">
          <button type="button" className={button} disabled={busy} onClick={() => { setDraft(null); setError(""); }}>Cancelar</button>
          <button type="submit" className={primary} disabled={busy} aria-busy={busy}>{busy ? "Guardando…" : "Guardar color"}</button>
        </footer>
      </form> : <>
        <div className="shrink-0 border-b border-pw-line bg-pw-canvas px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-end gap-2">
            <label className="grid min-w-36 flex-1 gap-1 text-sm font-semibold">Buscar color
              <input className={input} type="search" value={search} placeholder="Nombre o hexadecimal"
                onChange={event => setSearch(event.target.value)} />
            </label>
            {colors && <button type="button" className={primary}
              onClick={() => { setDraft({ name: "", hexCode: "" }); setNotice(""); }}>Nuevo color</button>}
          </div>
          {notice && <p role="status" className="mt-2 break-words text-sm text-pw-muted">{notice}</p>}
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-5">
          {error && <p role="alert" className="py-5 text-sm font-semibold">{error}</p>}
          {!results && !error && <p role="status" className="py-5 text-sm text-pw-muted">Cargando colores…</p>}
          {results?.length === 0 && <p className="py-5 text-sm text-pw-muted">No se encontraron colores.</p>}
          <ul className="divide-y divide-pw-line">
            {results?.map(color => <li key={color.id} className="flex items-center gap-3 py-2">
              <span aria-hidden="true" className="size-9 shrink-0 rounded-md border border-pw-line" style={{ backgroundColor: color.hexCode }} />
              <div className="min-w-0 flex-1">
                <p className="break-words text-sm font-bold">{color.name}</p>
                <p className="font-mono text-xs text-pw-muted">{color.hexCode}</p>
              </div>
              <button type="button" aria-label={`Editar ${color.name}`}
                className="min-h-11 shrink-0 rounded-lg px-3 text-sm font-semibold text-pw-muted hover:bg-pw-canvas hover:text-pw-ink focus-visible:outline-2 focus-visible:outline-pw-brand"
                onClick={() => { setDraft(color); setNotice(""); setError(""); }}>Editar</button>
            </li>)}
          </ul>
        </div>
      </>}
    </dialog>
  </>;
}
