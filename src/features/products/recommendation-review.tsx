import { useId, useLayoutEffect, useRef, useState } from "react";

export type RecommendedPresentation = {
  id: number;
  code: number;
  name: string | null;
  imageUrl: string | null;
  sizes: string[];
};

export const recommendationLimit = 60;

const action = "inline-flex min-h-11 items-center justify-center rounded-lg px-3 text-sm font-bold focus-visible:outline-2 focus-visible:outline-pw-brand disabled:opacity-50";
const outline = action + " border border-pw-line bg-pw-surface hover:bg-pw-canvas";

export function RecommendationReview({ items, onRemove, onClose }: {
  items: RecommendedPresentation[];
  onRemove: (id: number) => void;
  onClose: () => void;
}) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const link = useRef<HTMLInputElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const [copiedUrl, setCopiedUrl] = useState("");
  const [copyError, setCopyError] = useState("");
  const origin = import.meta.env.VITE_CATALOG_ORIGIN || "https://catalog.prettywomanboutiquenic.com";
  const href = items.length ? origin.replace(/\/$/, "") + "/recomendaciones?presentaciones=" + items.map(item => item.id).join(",") : "";

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    close.current?.focus();
    return () => element?.close();
  }, []);

  useLayoutEffect(() => {
    if (!copyError) return;
    link.current?.focus();
    link.current?.select();
  }, [copyError]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(href);
      setCopiedUrl(href);
      setCopyError("");
    } catch {
      setCopyError("Copia el enlace manualmente.");
    }
  }

  return <dialog ref={dialog} aria-labelledby={title} onCancel={event => { event.preventDefault(); onClose(); }}
    className="m-auto max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-3xl flex-col overflow-hidden rounded-2xl bg-pw-surface text-pw-ink shadow-2xl backdrop:bg-black/50 open:flex sm:max-h-[85dvh]">
    <header className="flex shrink-0 items-center justify-between gap-3 border-b border-pw-line px-4 py-3 sm:px-6">
      <div>
        <h2 id={title} className="text-xl font-extrabold">Revisar selección</h2>
        <p aria-live="polite" className="text-sm text-pw-muted">{items.length} {items.length === 1 ? "presentación" : "presentaciones"}</p>
      </div>
      <button ref={close} type="button" aria-label="Cerrar"
        className={action + " size-11 shrink-0 text-pw-muted hover:bg-pw-canvas"} onClick={onClose}>
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor"
          strokeWidth="1.8" strokeLinecap="round"><path d="m6 6 12 12M18 6 6 18" /></svg>
      </button>
    </header>
    <div className="flex min-h-0 flex-col sm:grid sm:grid-rows-[minmax(0,1fr)] sm:grid-cols-[minmax(0,1fr)_15rem] md:grid-cols-[minmax(0,1fr)_17rem]">
      <div className="min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6">
        {items.length ? <ul className="divide-y divide-pw-line">
          {items.map(item => <li key={item.id} className="flex items-center gap-3 py-2.5">
            {item.imageUrl ? <img src={item.imageUrl} alt="" loading="lazy" className="h-16 w-12 shrink-0 rounded-lg object-cover" />
              : <span aria-hidden="true" className="h-16 w-12 shrink-0 rounded-lg bg-pw-canvas" />}
            <div className="min-w-0 flex-1">
              <p className="wrap-break-word text-sm font-bold">{item.code}{item.name && ` · ${item.name}`}</p>
              <p className="mt-0.5 text-sm text-pw-muted">{item.sizes.join(" · ")}</p>
            </div>
            <button type="button" className={action + " size-11 shrink-0 text-pw-muted hover:bg-pw-brand-soft hover:text-pw-brand-deep"}
              title="Quitar de la selección"
              aria-label={`Quitar ${item.code}${item.name ? ` · ${item.name}` : ""}`}
              onClick={event => {
                const row = event.currentTarget.closest("li");
                const next = (row?.nextElementSibling ?? row?.previousElementSibling)?.querySelector("button");
                (next ?? close.current)?.focus();
                setCopyError("");
                onRemove(item.id);
              }}>
              <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none"
                stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5" />
              </svg>
            </button>
          </li>)}
        </ul> : <p className="py-6 text-sm text-pw-muted">La selección está vacía.</p>}
      </div>
      {href && <footer className="shrink-0 space-y-3 border-t border-pw-line bg-pw-canvas px-4 py-3 sm:overflow-y-auto sm:border-l sm:border-t-0 sm:p-5">
        <div>
          <h3 className="text-sm font-extrabold">Enlace del catálogo</h3>
          <p className="mt-0.5 text-sm text-pw-muted">La clienta verá las tallas disponibles al abrirlo.</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-1">
          <button type="button" className={action + " bg-pw-ink text-pw-surface hover:opacity-85"} onClick={() => void copyLink()}>
            Copiar enlace
          </button>
          <a href={href} target="_blank" rel="noreferrer" className={outline}>Ver enlace</a>
        </div>
        {copyError && <label className="grid gap-1 text-sm font-semibold">{copyError}
          <input ref={link} value={href} readOnly onFocus={event => event.target.select()}
            className="min-h-11 w-full min-w-0 rounded-lg border border-pw-line bg-pw-surface px-3 text-base focus-visible:outline-2 focus-visible:outline-pw-brand" />
        </label>}
        <p role="status" className={copiedUrl === href && !copyError ? "text-sm text-pw-muted" : "sr-only"}>
          {copiedUrl === href && !copyError ? "Enlace copiado." : ""}
        </p>
      </footer>}
    </div>
  </dialog>;
}
