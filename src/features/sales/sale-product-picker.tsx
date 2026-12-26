import { ZoomableImage } from "../../shared/ui/zoomable-image";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "../auth/auth-provider";
import { Pagination } from "../../shared/ui/pagination";
import { ErrorState, LoadingState } from "../../shared/ui/screen-state";
import { SaleShortcutHint } from "./sale-shortcut-hint";
import { getSaleProducts } from "./sales-api";
import { saleVariants, type SaleDraftLine, type SaleVariantOption } from "./sale-product-types";

const money = new Intl.NumberFormat("es-NI", { style: "currency", currency: "NIO" });

export function SaleProductPicker({
  lines,
  onAdd,
  onImportCart,
  disabled = false,
  showShortcut = false,
}: {
  lines: Pick<SaleDraftLine, "productVariantId">[];
  disabled?: boolean;
  showShortcut?: boolean;
  onAdd: (option: SaleVariantOption) => void;
  onImportCart?: () => void;
}) {
  const { request } = useAuth();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const codeId = useId();
  const resultsRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [selectedPresentation, setSelectedPresentation] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<Awaited<ReturnType<typeof getSaleProducts>> | null>(null);
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    if (open && !dialog.open) {
      dialog.showModal();
      codeRef.current?.focus();
    }
    if (!open && dialog.open) dialog.close();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, [open]);

  useEffect(() => {
    const query = code.trim();
    if (!open || !query || !/^\d+$/.test(query)) {
      setCatalog(null);
      setLoading(false);
      setError(null);
      return undefined;
    }

    let active = true;
    setLoading(true);
    setError(null);
    setCatalog(null);
    const timeout = window.setTimeout(() => {
      void getSaleProducts(request, { page, pageSize: 8, code: query })
        .then((result) => {
          if (active) setCatalog(result);
        })
        .catch((caught: unknown) => {
          if (active) setError(caught instanceof Error ? caught.message : "No se pudo buscar el catálogo.");
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [code, open, page, request, retry]);

  const options = useMemo(() => saleVariants(catalog?.items ?? []), [catalog]);
  const groups = useMemo(() => {
    const grouped = new Map<string, SaleVariantOption[]>();
    options.forEach((option) => {
      const key = `${option.product.id}:${option.presentationId}`;
      const group = grouped.get(key);
      if (group) group.push(option);
      else grouped.set(key, [option]);
    });
    return grouped;
  }, [options]);
  const hasMultiplePresentations = groups.size > 1;
  const visibleGroups = hasMultiplePresentations
    ? Array.from(groups).filter(([key]) => key === selectedPresentation)
    : Array.from(groups);
  const hasMultipleProducts = new Set(options.map(({ product }) => product.id)).size > 1;
  const close = () => setOpen(false);
  const openSearch = () => {
    setCode("");
    setPage(1);
    setSelectedPresentation(null);
    setCatalog(null);
    setError(null);
    setAnnouncement("");
    setOpen(true);
  };
  const addVariant = (option: SaleVariantOption) => {
    onAdd(option);
    setAnnouncement(`${option.product.name}, ${option.presentationName}${option.variant.sizeName ? `, talla ${option.variant.sizeName}` : ""}, añadida a la venta.`);
  };

  return (
    <>
      <button type="button" onClick={openSearch} disabled={disabled} aria-keyshortcuts={showShortcut ? "Alt+Shift+A" : undefined} className="inline-flex min-h-11 flex-wrap items-center justify-center gap-2 rounded-lg bg-pw-brand px-4 text-sm font-extrabold text-white hover:bg-pw-brand-deep disabled:opacity-50">
        Agregar prenda
        {showShortcut ? <SaleShortcutHint letter="A" /> : null}
      </button>
      {createPortal(
        <dialog
          ref={dialogRef}
          aria-labelledby={titleId}
          onCancel={(event) => {
            event.preventDefault();
            close();
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) close();
          }}
          className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-hidden rounded-2xl border border-pw-line bg-pw-surface p-0 text-pw-ink shadow-2xl backdrop:bg-black/45"
        >
          <div className="flex max-h-[calc(90dvh-2px)] flex-col [@media(max-height:32rem)]:block [@media(max-height:32rem)]:overflow-y-auto">
            <header className="flex items-center justify-between gap-3 border-b border-pw-line px-5 py-4">
              <h2 id={titleId} className="min-w-0 text-lg font-extrabold tracking-tight">Buscar prendas</h2>
              <div className="flex shrink-0 items-center gap-1 sm:gap-2">
                {onImportCart ? (
                  <button
                    type="button"
                    onClick={() => { close(); onImportCart(); }}
                    className="min-h-11 rounded-lg px-2 text-xs font-bold text-pw-muted hover:bg-pw-canvas hover:text-pw-ink sm:px-3 sm:text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pw-brand"
                  >
                    Importar carrito
                  </button>
                ) : null}
                <button type="button" onClick={close} aria-label="Cerrar búsqueda de prendas" className="grid size-11 shrink-0 place-items-center rounded-lg text-pw-muted hover:bg-pw-canvas hover:text-pw-ink">
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" className="size-4">
                    <path d="m6 6 12 12M18 6 6 18" />
                  </svg>
                </button>
              </div>
            </header>

            <div className="shrink-0 border-b border-pw-line bg-pw-canvas px-4 py-4 sm:px-5">
              <label htmlFor={codeId} className="grid gap-1.5 text-sm font-bold">
                Código de la prenda
                <input
                  id={codeId}
                  ref={codeRef}
                  type="search"
                  inputMode="numeric"
                  autoComplete="off"
                  value={code}
                  onChange={(event) => {
                    setCode(event.target.value);
                    setPage(1);
                    setSelectedPresentation(null);
                    setAnnouncement("");
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.preventDefault();
                  }}
                  placeholder="Ej. 7938"
                  className="min-h-12 w-full min-w-0 rounded-lg border border-pw-line bg-pw-surface px-3 text-base font-semibold tabular-nums placeholder:font-normal placeholder:text-pw-muted focus:border-pw-brand-deep focus:outline-2 focus:outline-pw-brand-deep"
                />
              </label>
            </div>

            <div ref={resultsRef} className="min-h-0 space-y-3 overflow-y-auto px-4 py-4 sm:px-5 [@media(max-height:32rem)]:overflow-visible">
              {!loading && !error && hasMultiplePresentations ? (
                <div role="group" aria-label="Presentaciones disponibles" className="flex gap-2 overflow-x-auto p-1">
                  {Array.from(groups, ([key, [first]]) => (
                    <div key={key} className={`flex max-w-52 shrink-0 items-stretch gap-1 rounded-lg border p-1.5 ${selectedPresentation === key ? "border-pw-brand-deep bg-pw-brand-soft" : "border-pw-line"}`}>
                      {first.imageUrl ? (
                        <ZoomableImage
                          src={first.imageUrl}
                          name={`Código ${first.product.code} · ${first.presentationName}`}
                          className="size-14 shrink-0 rounded-md bg-pw-canvas sm:size-16"
                          fit="contain"
                        />
                      ) : (
                        <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center rounded-md bg-pw-brand-soft text-xs text-pw-brand-deep sm:size-16">{first.product.code}</span>
                      )}
                      <button
                        type="button"
                        aria-pressed={selectedPresentation === key}
                        onClick={() => {
                          setSelectedPresentation(key);
                          if (resultsRef.current) resultsRef.current.scrollTop = 0;
                        }}
                        className="min-w-0 rounded-md px-2 text-left text-xs font-extrabold wrap-anywhere hover:bg-pw-canvas focus-visible:outline-2 focus-visible:outline-pw-brand-deep aria-pressed:text-pw-brand-deep"
                      >
                        {first.presentationName}{hasMultipleProducts ? <small className="block font-normal">Código {first.product.code}</small> : null}
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}

              {!code.trim() ? <p className="px-1 py-2 text-sm text-pw-muted">Escribe un código para consultar las prendas disponibles.</p> : null}
              {code.trim() && !/^\d+$/.test(code.trim()) ? <p role="status" className="text-sm text-pw-muted">El código debe contener solo números.</p> : null}
              {loading ? <LoadingState /> : null}
              {!loading && error ? <ErrorState title="No se pudo buscar el catálogo" description={error} onRetry={() => setRetry((value) => value + 1)} /> : null}
              {!loading && !error && catalog && options.length === 0 ? <p className="px-1 py-2 text-sm text-pw-muted">No encontramos prendas disponibles con ese código.</p> : null}
              {!loading && !error && hasMultiplePresentations && visibleGroups.length === 0 ? (
                <p className="px-1 py-2 text-sm text-pw-muted">Elige una presentación para ver las tallas disponibles.</p>
              ) : null}
              {!loading && !error && visibleGroups.length > 0 ? (
                <div className="grid gap-3">
                  {visibleGroups.map(([key, group]) => {
                    const first = group[0];
                    return (
                      <section key={key} className="overflow-hidden rounded-xl border border-pw-line">
                        <header className="flex min-h-11 items-center gap-3 bg-pw-canvas px-3 py-2.5 sm:px-4">
                          {!hasMultiplePresentations && first.imageUrl ? (
                            <ZoomableImage
                              src={first.imageUrl}
                              name={`Código ${first.product.code} · ${first.presentationName}`}
                              className="size-12 shrink-0 rounded-md bg-pw-surface"
                              fit="contain"
                            />
                          ) : null}
                          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <p className="text-xs font-extrabold text-pw-brand-deep">Código {first.product.code}</p>
                            <h3 className="text-sm font-extrabold text-pw-ink">{first.presentationName}</h3>
                            <p className="min-w-0 text-xs text-pw-muted">{first.product.subcategoryName?.trim() || "Sin subcategoría"}</p>
                          </div>
                        </header>
                        <div className="border-t border-pw-line px-3 sm:px-4">
                          <div className="min-w-0 divide-y divide-pw-line">
                            {group.map((option) => {
                              const added = lines.some((line) => line.productVariantId === option.variant.id);
                              const price = option.variant.discountedSalePrice ?? option.variant.salePrice;
                              const size = option.variant.sizeName || "Talla única";
                              return (
                                <div key={option.variant.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2">
                                  <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 sm:grid sm:grid-cols-[minmax(4rem,0.6fr)_minmax(7rem,1fr)_minmax(0,1fr)] sm:gap-x-4">
                                    <p className="text-sm font-bold text-pw-ink">{size}</p>
                                    <p className="text-sm font-semibold tabular-nums">{money.format(price)}</p>
                                    <p className="text-xs tabular-nums text-pw-muted">{option.variant.availableQuantity} {option.variant.availableQuantity === 1 ? "disponible" : "disponibles"}</p>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={added || disabled}
                                    onClick={() => addVariant(option)}
                                    className="min-h-11 min-w-20 rounded-lg border border-pw-line bg-pw-brand-soft px-3 text-xs font-bold text-pw-ink hover:border-pw-brand-deep disabled:cursor-default disabled:bg-pw-canvas disabled:text-pw-muted"
                                  >
                                    {added ? "Agregada" : "Agregar"}
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </section>
                    );
                  })}
                </div>
              ) : null}
              {catalog && catalog.totalPages > 1 ? <Pagination page={catalog.page} totalPages={catalog.totalPages} onPageChange={(nextPage) => {
                setSelectedPresentation(null);
                setPage(nextPage);
              }} /> : null}
              <p className="sr-only" role="status" aria-live="polite">{announcement}</p>
            </div>

            <footer className="flex shrink-0 justify-end border-t border-pw-line px-4 py-3 sm:px-5">
              <button type="button" onClick={close} className="min-h-11 rounded-lg border border-pw-line bg-pw-canvas px-5 text-sm font-bold hover:border-pw-brand-deep">Listo</button>
            </footer>
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}
