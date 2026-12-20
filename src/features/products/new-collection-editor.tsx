import { useRef, useState, type FormEvent } from "react";

type Presentation = { id: number; code: number; productName: string; name: string | null; imageUrl: string | null };

const path = "/api/v1/products/new-collection";
const limit = 60;
const button = "min-h-11 rounded-lg border border-pw-line px-3 text-sm font-bold disabled:opacity-50";

const rowAction = "inline-flex min-h-11 min-w-10 items-center justify-center rounded-lg text-sm font-bold text-pw-ink hover:bg-pw-brand-soft focus-visible:outline-2 focus-visible:outline-pw-brand disabled:opacity-35";

function PresentationLabel({ item }: { item: Presentation }) {
  return <div className="flex min-w-0 flex-1 items-center gap-3">
    <div className="grid h-14 w-11 shrink-0 place-items-center overflow-hidden rounded-md bg-pw-brand-soft text-xs font-bold text-pw-brand-deep">
      {item.imageUrl ? <img src={item.imageUrl} alt="" loading="lazy" className="h-full w-full object-cover" /> : "—"}
    </div>
    <div className="min-w-0 space-y-0.5">
      <p className="line-clamp-2 text-sm font-extrabold leading-snug" title={item.productName}>{item.productName}</p>
      <p className="text-xs text-pw-muted">#{item.code} · {item.name || "Sin color especificado"}</p>
    </div>
  </div>;
}

export function NewCollectionEditor({ request }: { request: (path: string, options?: RequestInit) => Promise<Response> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState<Presentation[] | null>(null);
  const [results, setResults] = useState<Presentation[] | null>(null);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [mobilePanel, setMobilePanel] = useState<"selected" | "search">("selected");

  async function load(url: string): Promise<Presentation[]> {
    const response = await request(url);
    if (!response.ok) throw new Error();
    return response.json();
  }

  async function open() {
    setSelected(null);
    setResults(null);
    setError("");
    setNotice("");
    setSearch("");
    setMobilePanel("selected");
    setConfirmClear(false);
    dialog.current?.showModal();
    setBusy(true);
    try { setSelected(await load(path)); }
    catch { setError("No se pudo cargar la colección. Cierra la ventana y vuelve a abrirla para reintentar."); }
    finally { setBusy(false); }
  }

  async function find(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !search.trim()) return;
    setBusy(true);
    setError("");
    setResults(null);
    try { setResults(await load(path + "?search=" + encodeURIComponent(search.trim()))); }
    catch { setError("No se pudo completar la búsqueda."); }
    finally { setBusy(false); }
  }

  function move(index: number, offset: number) {
    setSelected(current => {
      if (!current) return current;
      const reordered = [...current];
      const next = index + offset;
      [reordered[index], reordered[next]] = [reordered[next], reordered[index]];
      return reordered;
    });
  }

  async function save() {
    if (busy || !selected) return;
    setBusy(true);
    setError("");
    try {
      const response = await request(path, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(selected.map(item => item.id)),
      });
      if (!response.ok) throw new Error();
      dialog.current?.close();
      setNotice("Nueva colección guardada.");
    } catch { setError("No se pudo guardar la colección. Vuelve a intentarlo."); }
    finally { setBusy(false); }
  }

  return <>
    <button type="button" className={button + " inline-flex w-11 shrink-0 items-center justify-center bg-white px-0 sm:w-auto sm:px-3"}
      aria-label="Nueva colección" title="Nueva colección" onClick={() => void open()}>
      <span className="hidden sm:inline">Nueva colección</span>
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 sm:hidden" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5" />
      </svg>
    </button>
    <span role="status" className={notice ? "sr-only lg:not-sr-only lg:text-sm lg:text-pw-muted" : "sr-only"}>{notice}</span>
    <dialog ref={dialog} aria-labelledby="new-collection-title" onCancel={event => { if (busy) event.preventDefault(); }}
      className="m-auto max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-5xl flex-col overflow-hidden rounded-2xl border border-pw-line bg-pw-surface text-pw-ink shadow-2xl backdrop:bg-black/50 open:flex sm:max-h-[90dvh] sm:w-[calc(100%-3rem)]">
      <header className="flex shrink-0 items-center justify-between gap-4 border-b border-pw-line px-4 py-3 sm:px-6">
        <h2 id="new-collection-title" className="text-xl font-extrabold">Nueva colección</h2>
        <button type="button" className={rowAction + " size-11 shrink-0 border border-pw-line text-xl"}
          aria-label="Cerrar" disabled={busy} onClick={() => dialog.current?.close()}>×</button>
      </header>
      {(error || busy) && <div className="shrink-0 space-y-1 border-b border-pw-line px-4 py-2 sm:px-6">
        {error && <p role="alert" className="text-sm font-bold text-pw-brand-deep">{error}</p>}
        {busy && <p role="status" className="text-sm text-pw-muted">Cargando…</p>}
      </div>}
      {selected && <>
        <div className="grid shrink-0 grid-cols-2 gap-1 border-b border-pw-line bg-pw-canvas p-2 lg:hidden" role="group" aria-label="Sección del editor">
          <button type="button" className={rowAction + " aria-pressed:bg-pw-brand-soft"} aria-pressed={mobilePanel === "selected"}
            onClick={() => setMobilePanel("selected")}>Selección ({selected.length})</button>
          <button type="button" className={rowAction + " aria-pressed:bg-pw-brand-soft"} aria-pressed={mobilePanel === "search"}
            onClick={() => setMobilePanel("search")}>Agregar prendas</button>
        </div>
        <div className="grid min-h-0 flex-1 overflow-hidden lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <section aria-label="Buscar presentaciones"
            className={(mobilePanel === "search" ? "flex" : "hidden") + " min-h-0 min-w-0 flex-col bg-pw-canvas lg:flex lg:border-r lg:border-pw-line"}>
            <div className="shrink-0 border-b border-pw-line p-4">
              <h3 className="mb-3 hidden font-extrabold lg:block">Agregar prendas</h3>
              <form className="flex items-end gap-2" onSubmit={find}>
                <label className="grid min-w-0 flex-1 gap-1.5 text-sm font-bold">
                  Buscar por código o nombre
                  <input type="search" value={search} onChange={event => setSearch(event.target.value)}
                    className="min-h-11 min-w-0 rounded-lg border border-pw-line bg-pw-surface px-3 font-normal focus-visible:outline-2 focus-visible:outline-pw-brand"
                    placeholder="Ej. 7880" />
                </label>
                <button className={button + " shrink-0 bg-pw-surface hover:bg-pw-brand-soft"} disabled={busy || !search.trim()}>Buscar</button>
              </form>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-2">
              {results === null && !busy && !error && <p className="py-3 text-sm text-pw-muted">Busca una prenda para elegir qué color agregar.</p>}
              {results?.length === 0 && <p className="py-3 text-sm text-pw-muted">No hay coincidencias entre los productos publicados.</p>}
              <ul className="divide-y divide-pw-line">
                {results?.map(item => {
                  const added = selected.some(entry => entry.id === item.id);
                  return <li key={item.id} className="flex items-center gap-2 py-2.5">
                    <PresentationLabel item={item} />
                    <button type="button" className={button + " shrink-0 bg-pw-surface hover:bg-pw-brand-soft"} disabled={busy || added || selected.length >= limit}
                      onClick={() => setSelected(current => [...(current ?? []), item])}>{added ? "Agregada" : "Agregar"}</button>
                  </li>;
                })}
              </ul>
            </div>
          </section>
          <section aria-labelledby="new-collection-selection"
            className={(mobilePanel === "selected" ? "flex" : "hidden") + " min-h-0 min-w-0 flex-col lg:flex"}>
            <div className="shrink-0 border-b border-pw-line px-4 py-3 sm:px-5">
              <div className="flex items-center justify-between gap-3">
                <h3 id="new-collection-selection" className="text-sm font-extrabold sm:text-base">Presentaciones seleccionadas</h3>
                <span className="shrink-0 rounded-full bg-pw-brand-soft px-2.5 py-1 text-xs font-extrabold tabular-nums text-pw-brand-deep"
                  aria-label={`${selected.length} de ${limit} presentaciones`}>{selected.length}/{limit}</span>
              </div>
              <p className="mt-1 text-xs text-pw-muted">El catálogo muestra las presentaciones con stock en este orden.</p>

            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-2 sm:px-5">
              {selected.length === 0 && <p className="py-3 text-sm text-pw-muted">Aún no hay presentaciones seleccionadas.</p>}
              <ol className="divide-y divide-pw-line">
                {selected.map((item, index) => <li key={item.id} className="flex items-center gap-2 py-2.5 sm:gap-3">
                  <span aria-hidden="true" className="w-5 shrink-0 text-center text-xs font-bold tabular-nums text-pw-muted">{index + 1}</span>
                  <PresentationLabel item={item} />
                  <div className="flex shrink-0 items-center rounded-lg border border-pw-line">
                    <button type="button" className={rowAction} disabled={busy || index === 0}
                      aria-label={`Subir ${item.code} · ${item.name ?? "Sin color"}`} onClick={() => move(index, -1)}>↑</button>
                    <button type="button" className={rowAction} disabled={busy || index === selected.length - 1}
                      aria-label={`Bajar ${item.code} · ${item.name ?? "Sin color"}`} onClick={() => move(index, 1)}>↓</button>
                    <button type="button" className={rowAction + " border-l border-pw-line text-pw-brand-deep"} disabled={busy} title="Quitar de la colección"
                      aria-label={`Quitar ${item.code} · ${item.name ?? "Sin color"}`}
                      onClick={() => setSelected(current => current?.filter(entry => entry.id !== item.id) ?? null)}>
                      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none"
                        stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5" />
                      </svg>
                    </button>
                  </div>
                </li>)}
              </ol>
            </div>
          </section>
        </div>
      </>}
      <footer className="shrink-0 border-t border-pw-line bg-pw-surface px-4 py-3 sm:px-6">
        {confirmClear ? <div role="group" aria-label="Confirmar que quieres quitar todas las presentaciones"
          className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold">¿Quitar todas las presentaciones?</p>
            <p className="mt-1 text-xs text-pw-muted">La colección pública quedará vacía al guardar.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={button} onClick={() => setConfirmClear(false)}>Cancelar</button>
            <button type="button" className={button + " border-pw-brand bg-pw-brand-soft text-pw-brand-deep"} onClick={() => {
              setSelected([]);
              setConfirmClear(false);
            }}>Quitar todas</button>
          </div>
        </div> : <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button"
            className="min-h-11 rounded-lg border border-pw-brand px-3 text-sm font-extrabold text-pw-brand-deep hover:bg-pw-brand-soft focus-visible:outline-2 focus-visible:outline-pw-brand disabled:border-pw-line disabled:opacity-45"
            disabled={busy || !selected?.length} onClick={() => setConfirmClear(true)}>Quitar todas</button>
          <button type="button" className="min-h-11 rounded-lg border border-pw-brand bg-pw-brand-soft px-4 text-sm font-extrabold text-pw-brand-deep hover:border-pw-brand-deep focus-visible:outline-2 focus-visible:outline-pw-brand disabled:opacity-50"
            disabled={busy || !selected} onClick={() => void save()}>Guardar colección</button>
        </div>}
      </footer>
    </dialog>
  </>;
}
