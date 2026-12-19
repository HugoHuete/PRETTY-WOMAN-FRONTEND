import { useRef, useState, type FormEvent } from "react";

type Presentation = { id: number; code: number; productName: string; name: string | null; imageUrl: string | null };

const path = "/api/v1/products/new-collection";
const limit = 60;
const button = "min-h-11 rounded-lg border border-pw-line px-3 text-sm font-bold disabled:opacity-50";

function PresentationLabel({ item }: { item: Presentation }) {
  return <div className="flex min-w-0 flex-1 items-center gap-3">
    {item.imageUrl && <img src={item.imageUrl} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded-lg object-cover" />}
    <div className="min-w-0">
      <p className="text-sm font-bold">{item.code} · {item.productName}</p>
      <p className="text-xs text-pw-muted">{item.name || "Sin color especificado"}</p>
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
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className={button} onClick={() => void open()}>Gestionar nueva colección</button>
      <span role="status" className="text-sm text-pw-muted">{notice}</span>
    </div>
    <dialog ref={dialog} aria-labelledby="new-collection-title" onCancel={event => { if (busy) event.preventDefault(); }}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-4xl overflow-y-auto rounded-2xl border border-pw-line bg-pw-canvas text-pw-ink shadow-xl backdrop:bg-black/45">
      <header className="flex items-center justify-between gap-4 border-b border-pw-line p-4">
        <h2 id="new-collection-title" className="text-lg font-extrabold">Nueva colección</h2>
        <button type="button" className={button} disabled={busy} onClick={() => dialog.current?.close()}>Cerrar</button>
      </header>
      <div className="space-y-4 p-4">
        {error && <p role="alert" className="text-sm font-bold text-pw-brand-deep">{error}</p>}
        {busy && <p role="status" className="text-sm">Cargando…</p>}
        {selected && <div className="grid gap-6 sm:grid-cols-2">
          <section className="min-w-0 space-y-3">
            <form className="flex flex-wrap items-end gap-2" onSubmit={find}>
              <label className="grid min-w-0 flex-1 gap-1 text-sm font-bold">
                Buscar por código o nombre
                <input type="search" value={search} onChange={event => setSearch(event.target.value)}
                  className="min-h-11 rounded-lg border border-pw-line bg-pw-canvas px-3" />
              </label>
              <button className={button} disabled={busy || !search.trim()}>Buscar</button>
            </form>
            {results?.length === 0 && <p className="text-sm text-pw-muted">No hay coincidencias entre los productos publicados.</p>}
            <ul className="divide-y divide-pw-line">
              {results?.map(item => {
                const added = selected.some(entry => entry.id === item.id);
                return <li key={item.id} className="flex items-center gap-2 py-2">
                  <PresentationLabel item={item} />
                  <button type="button" className={button} disabled={busy || added || selected.length >= limit}
                    onClick={() => setSelected(current => [...(current ?? []), item])}>{added ? "Agregada" : "Agregar"}</button>
                </li>;
              })}
            </ul>
          </section>
          <section className="min-w-0 space-y-2">
            <h3 className="font-bold">Presentaciones seleccionadas ({selected.length}/{limit})</h3>
            <p className="text-xs text-pw-muted">Las presentaciones agotadas se ocultan del catálogo hasta que tengan stock.</p>
            {selected.length === 0 && <p className="text-sm text-pw-muted">Aún no hay presentaciones seleccionadas.</p>}
            <ol className="divide-y divide-pw-line">
              {selected.map((item, index) => <li key={item.id} className="flex flex-wrap items-center gap-2 py-2">
                <PresentationLabel item={item} />
                <div className="flex gap-1">
                  <button type="button" className={button} disabled={busy || index === 0}
                    aria-label={`Subir ${item.code} · ${item.name ?? "Sin color"}`} onClick={() => move(index, -1)}>↑</button>
                  <button type="button" className={button} disabled={busy || index === selected.length - 1}
                    aria-label={`Bajar ${item.code} · ${item.name ?? "Sin color"}`} onClick={() => move(index, 1)}>↓</button>
                  <button type="button" className={button} disabled={busy}
                    onClick={() => setSelected(current => current?.filter(entry => entry.id !== item.id) ?? null)}>Quitar</button>
                </div>
              </li>)}
            </ol>
          </section>
        </div>}
      </div>
      <footer className="sticky bottom-0 flex justify-end border-t border-pw-line bg-pw-canvas p-4">
        <button type="button" className={button + " bg-pw-brand-soft text-pw-brand-deep"} disabled={busy || !selected}
          onClick={() => void save()}>Guardar colección</button>
      </footer>
    </dialog>
  </>;
}
