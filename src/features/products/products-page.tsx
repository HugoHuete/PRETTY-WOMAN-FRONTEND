import { NewCollectionEditor } from "./new-collection-editor";
﻿import { Fragment, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/auth-provider";
import { usePageActions } from "../../shared/layout/page-actions-context";
import { FilterBar } from "../../shared/ui/filter-bar";
import { Pagination } from "../../shared/ui/pagination";
import { EmptyState, ErrorState, LoadingState } from "../../shared/ui/screen-state";
import { SelectControl } from "../../shared/ui/select-control";
import { StatusBadge } from "../../shared/ui/status-badge";
import { useToast } from "../../shared/ui/toast-context";
import { PresentationColorEditor } from "./presentation-color-editor";
import { ProductPresentationImages } from "./product-presentation-images";
import { buildProductsPath, defaultProductFilters, formatProductPrice, productAvailability, productAvailabilityLabel, productAvailabilityTone, productPresentationLabel, productSizeCount, productTotals, type PaginatedProducts, type ProductCategory, type ProductDTO, type ProductFilters, type ProductImageDTO, type ProductInventoryMovementDTO, type ProductSize, type ProductSubcategory } from "./product-types";
import { ZoomableImage } from "../../shared/ui/zoomable-image";
import type { RequestFn } from "./product-images-api";

type Presentation = ProductDTO["presentations"][number];
type Variant = Presentation["sizes"][number];
type GroupMode = "product" | "presentation";
type ProductError = { detail: string; forbidden: boolean };

function fromParams(params: URLSearchParams): ProductFilters {
  const page = Number(params.get("page")), pageSize = Number(params.get("pageSize"));
  return { ...defaultProductFilters, page: Number.isInteger(page) && page > 0 ? page : 1, pageSize: Number.isInteger(pageSize) && pageSize > 0 ? Math.min(pageSize, 100) : defaultProductFilters.pageSize, availability: params.get("availability") ?? defaultProductFilters.availability, codeDescending: (params.get("codeDescending") ?? String(defaultProductFilters.codeDescending)) === "true", code: params.get("code") ?? "", categoryId: params.get("categoryId") ?? "", subcategoryId: params.get("subcategoryId") ?? "", sizeId: params.get("sizeId") ?? "" };
}
async function detail(response: Response, fallback: string) { try { const body = await response.json() as { detail?: string; title?: string }; return body.detail ?? body.title ?? fallback; } catch { return fallback; } }
function query(filters: ProductFilters) { return buildProductsPath(filters).slice("/api/v1/products?".length); }
function text(value: string | null | undefined, fallback = "Sin nombre") { return value?.trim() || fallback; }
function lowestPrice(product: ProductDTO) {
  let lowest: { current: number; regular: number } | undefined;
  for (const presentation of product.presentations) {
    for (const size of presentation.sizes) {
      const current = size.discountedSalePrice ?? size.salePrice;
      if (!lowest || current < lowest.current || (current === lowest.current && size.salePrice < lowest.regular)) {
        lowest = { current, regular: size.salePrice };
      }
    }
  }
  return lowest;
}

function price(product: ProductDTO) {
  const lowest = lowestPrice(product);
  return lowest ? formatProductPrice(lowest.current) : "Sin precio";
}
function imageFor(product: ProductDTO, cache: Record<number, ProductImageDTO[]>) { return product.presentations.flatMap((p) => cache[p.id] ?? []).find((image) => image.isPrimary)?.thumbnailUrl ?? product.primaryImageUrl ?? product.presentations[0]?.primaryImageUrl ?? null; }

export function ProductsPage() {
  const { request } = useAuth(); const { showToast } = useToast(); const { setAction, setHeading } = usePageActions();
  const [params, setParams] = useSearchParams(); const filters = useMemo(() => fromParams(params), [params]);
  const [products, setProducts] = useState<PaginatedProducts | null>(null); const [categories, setCategories] = useState<ProductCategory[]>([]); const [subcategories, setSubcategories] = useState<ProductSubcategory[]>([]); const [sizes, setSizes] = useState<ProductSize[]>([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState<ProductError | null>(null); const [retry, setRetry] = useState(0); const [expanded, setExpanded] = useState<string | null>(null); const [view, setView] = useState<"table" | "grid">("grid"); const [group, setGroup] = useState<GroupMode>("presentation"); const [cache, setCache] = useState<Record<number, ProductImageDTO[]>>({}); const [dialog, setDialog] = useState<{ product: ProductDTO; presentation?: Presentation } | null>(null); const [movement, setMovement] = useState<{ product: ProductDTO; presentation?: Presentation; variant?: Variant } | null>(null); const [imageManager, setImageManager] = useState<ProductDTO | null>(null); const [priceEditor, setPriceEditor] = useState<{ product: ProductDTO; presentation?: Presentation } | null>(null); const [code, setCode] = useState(filters.code); const [pageSizeDraft, setPageSizeDraft] = useState(String(filters.pageSize)); const [exporting, setExporting] = useState(false); const requestId = useRef(0);
  useEffect(() => { setHeading({ title: "Productos", breadcrumbs: "Inventario" }); return () => setHeading(null); }, [setHeading]);
  useEffect(() => { setAction(<button type="button" disabled={exporting} className="inline-flex min-h-11 items-center rounded-lg border border-pw-line bg-white px-4 text-sm font-extrabold text-pw-ink" onClick={() => void exportProducts(request, filters, setExporting, showToast)}>{exporting ? "Preparando Excel…" : "Descargar Excel"}</button>); return () => setAction(null); }, [exporting, filters, request, setAction, showToast]);
  useEffect(() => setCode(filters.code), [filters.code]);
  useEffect(() => setPageSizeDraft(String(filters.pageSize)), [filters.pageSize]);
  useEffect(() => { if (code === filters.code) return undefined; const timer = window.setTimeout(() => setParams(query({ ...filters, code, availability: filters.availability, page: 1 })), 600); return () => window.clearTimeout(timer); }, [code, filters, setParams]);
  useEffect(() => {
    let active = true; const load = async (path: string) => { try { const response = await request(path); return response.ok ? await response.json() : null; } catch { return null; } };
    void Promise.all([load("/api/v1/categories"), load("/api/v1/sizes"), load("/api/v1/subcategories")]).then(([a, b, c]) => { if (!active) return; if (a) setCategories(a as ProductCategory[]); if (b) setSizes(b as ProductSize[]); if (c) setSubcategories(c as ProductSubcategory[]); }); return () => { active = false; };
  }, [request]);
  useEffect(() => {
    const current = ++requestId.current; const requestFilters = filters; setLoading(true); setError(null);
    void (async () => { try { const response = await request(buildProductsPath(requestFilters)); if (!response.ok) { if (current === requestId.current) setError({ detail: await detail(response, "No se pudieron cargar los productos."), forbidden: response.status === 403 }); return; } const result = await response.json() as PaginatedProducts; if (current === requestId.current) setProducts(result); } catch { if (current === requestId.current) setError({ detail: "No se pudieron cargar los productos.", forbidden: false }); } finally { if (current === requestId.current) setLoading(false); } })();
  }, [filters, params, request, retry]);
  const update = (next: ProductFilters) => { const nextParams = new URLSearchParams(query(next)); if (next.availability === "") nextParams.set("availability", ""); setParams(nextParams.toString()); };
  const applyPageSize = () => { const parsed = pageSizeDraft.trim() ? Number(pageSizeDraft) : Number.NaN; const pageSize = Number.isInteger(parsed) ? Math.min(100, Math.max(1, parsed)) : filters.pageSize; setPageSizeDraft(String(pageSize)); if (pageSize !== filters.pageSize) update({ ...filters, page: 1, pageSize }); };
  const filter = (key: keyof Pick<ProductFilters, "availability" | "categoryId" | "subcategoryId" | "sizeId">) => (event: ChangeEvent<HTMLSelectElement>) => update({ ...filters, [key]: event.target.value, ...(key === "categoryId" ? { subcategoryId: "" } : {}), page: 1 });
  const clear = () => { setCode(""); update({ ...defaultProductFilters, codeDescending: filters.codeDescending }); };
  const activeFilters = Boolean(filters.availability || filters.code || filters.categoryId || filters.subcategoryId || filters.sizeId);
  const subcategoryOptions = filters.categoryId ? subcategories.filter((item) => String(item.categoryId) === filters.categoryId) : subcategories;
  const imagesChanged = (id: number, images: ProductImageDTO[]) => { setCache((old) => ({ ...old, [id]: images })); const primary = images.find((image) => image.isPrimary)?.thumbnailUrl; if (!primary) return; setProducts((old) => old ? { ...old, items: old.items.map((product) => ({ ...product, primaryImageUrl: product.presentations.some((p) => p.id === id) ? primary : product.primaryImageUrl, presentations: product.presentations.map((p) => p.id === id ? { ...p, primaryImageUrl: primary } : p) })) } : old); };
  function colorSaved(productId: number, presentationId: number, colorId: number | null) {
    const updatePresentation = (presentation: Presentation) =>
      presentation.id === presentationId ? { ...presentation, colorId } : presentation;
    const updateProduct = (product: ProductDTO) =>
      product.id === productId ? { ...product, presentations: product.presentations.map(updatePresentation) } : product;
    setProducts(current => current && { ...current, items: current.items.map(updateProduct) });
    setDialog(current => current && {
      product: updateProduct(current.product),
      presentation: current.presentation && updatePresentation(current.presentation),
    });
  }
  return <div className="space-y-5">
    <NewCollectionEditor request={request} />
    <FilterBar aria-label="Filtros de productos" onSubmit={(event) => event.preventDefault()}>
      <label className="grid min-w-48 flex-1 gap-1.5 text-xs font-extrabold text-pw-muted" htmlFor="product-code">Código o referencia<input aria-label="Código o referencia" id="product-code" type="search" inputMode="numeric" placeholder="Ej. 1042" value={code} onChange={(event) => setCode(event.target.value)} className="min-h-11 rounded-lg border border-pw-line bg-white px-3 text-sm text-pw-ink" /></label>
      <label className="grid min-w-44 gap-1.5 text-xs font-extrabold text-pw-muted" htmlFor="product-category">Categoría<SelectControl aria-label="Categoría" id="product-category" searchable searchPlaceholder="Buscar categoría…" value={filters.categoryId} options={[{ value: "", label: "Todas" }, ...categories.map((item) => ({ value: String(item.id), label: item.name }))]} onChange={filter("categoryId")} /></label>
      <label className="grid min-w-44 gap-1.5 text-xs font-extrabold text-pw-muted" htmlFor="product-subcategory">Subcategoría<SelectControl aria-label="Subcategoría" id="product-subcategory" searchable searchPlaceholder="Buscar subcategoría…" value={filters.subcategoryId} options={[{ value: "", label: "Todas" }, ...subcategoryOptions.map((item) => ({ value: String(item.id), label: item.name }))]} onChange={filter("subcategoryId")} /></label>
      <label className="grid min-w-44 gap-1.5 text-xs font-extrabold text-pw-muted" htmlFor="product-size">Talla<SelectControl aria-label="Talla" id="product-size" searchable searchPlaceholder="Buscar talla…" value={filters.sizeId} options={[{ value: "", label: "Todas" }, ...sizes.map((item) => ({ value: String(item.id), label: item.name }))]} onChange={filter("sizeId")} /></label>
      <label className="grid min-w-44 gap-1.5 text-xs font-extrabold text-pw-muted" htmlFor="product-availability">Disponibilidad<SelectControl aria-label="Disponibilidad" id="product-availability" value={filters.availability} options={[{ value: "", label: "Todos" }, { value: "1", label: "Disponible" }, { value: "2", label: "Reservado" }, { value: "3", label: "No disponible" }]} onChange={filter("availability")} /></label>
      {activeFilters ? <button type="button" onClick={clear} className="min-h-11 rounded-lg border border-pw-line px-4 text-sm font-extrabold text-pw-ink">Limpiar filtros</button> : null}
    </FilterBar>
    {loading ? <LoadingState /> : null}{!loading && error?.forbidden ? <ErrorState title="Acceso restringido" description="No tienes permiso para ver los productos." /> : null}{!loading && error && !error.forbidden ? <ErrorState title="No pudimos cargar los productos" description={error.detail} onRetry={() => setRetry((value) => value + 1)} /> : null}
    {!loading && !error && products?.totalCount === 0 ? <EmptyState title={activeFilters ? "No hay productos que coincidan" : "Aún no hay productos"} description="Prueba con otros filtros o restablece los valores." /> : null}
    {!error && products && products.totalCount > 0 ? <><div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><p aria-live="polite" className="text-sm text-pw-muted"><strong className="text-pw-ink">{products.totalCount} {products.totalCount === 1 ? "producto" : "productos"}</strong> en el catálogo</p><div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-nowrap"><div className="w-full sm:w-44"><SelectControl aria-label="Ordenar código" id="product-order" value={filters.codeDescending ? "desc" : "asc"} options={[{ value: "asc", label: "Código: menor a mayor" }, { value: "desc", label: "Código: mayor a menor" }]} onChange={(event) => update({ ...filters, codeDescending: event.target.value === "desc", page: 1 })} /></div><div className="w-full sm:w-44"><SelectControl aria-label="Agrupar por" id="product-group" value={group} options={[{ value: "product", label: "Producto" }, { value: "presentation", label: "Presentación" }]} onChange={(event) => setGroup(event.target.value as GroupMode)} /></div><div aria-label="Vista" className="inline-flex min-h-11 shrink-0 rounded-lg border border-pw-line bg-pw-canvas p-1"><button type="button" aria-label="Tabla" aria-pressed={view === "table"} className={view === "table" ? "rounded-md bg-white px-3 text-sm font-extrabold text-pw-brand-deep shadow-sm" : "rounded-md px-3 text-sm font-extrabold text-pw-muted"} onClick={() => setView("table")}>Tabla</button><button type="button" aria-label="Cuadrícula" aria-pressed={view === "grid"} className={view === "grid" ? "rounded-md bg-white px-3 text-sm font-extrabold text-pw-brand-deep shadow-sm" : "rounded-md px-3 text-sm font-extrabold text-pw-muted"} onClick={() => setView("grid")}>Cuadrícula</button></div><label className="flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-pw-line bg-white px-3 text-xs font-extrabold text-pw-muted" htmlFor="products-page-size">Por página<input aria-label="Productos por página" id="products-page-size" type="number" min={1} max={100} step={1} inputMode="numeric" value={pageSizeDraft} onChange={(event) => setPageSizeDraft(event.target.value)} onBlur={applyPageSize} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }} className="min-h-8 w-14 rounded-md border border-pw-line px-2 text-center text-sm font-bold text-pw-ink" /></label></div></div>{!loading ? <>{view === "table" ? <ProductsTable products={products.items} cache={cache} group={group} expanded={expanded} toggle={(rowKey) => setExpanded((old) => old === rowKey ? null : rowKey)} onMovement={(product, presentation, variant) => setMovement({ product, presentation, variant })} onProductMovement={(product) => setMovement({ product })} onManageImages={(product) => setImageManager(product)} onManagePrice={(product, presentation) => setPriceEditor({ product, presentation })} /> : <ProductGrid products={products.items} group={group} cache={cache} onVariants={(product, presentation) => setDialog({ product, presentation })} />}<Pagination page={products.page} totalPages={products.totalPages} onPageChange={(page) => update({ ...filters, page })} /></> : null}</> : null}
    {dialog && !imageManager ? <VariantsDialog item={dialog} request={request} onColorSaved={colorSaved} onManageImages={() => setImageManager(dialog.product)} onClose={() => setDialog(null)} onMovement={(product, presentation, variant) => { setDialog(null); setMovement({ product, presentation, variant }); }} /> : null}{imageManager ? <ProductImagesDialog product={products?.items.find((product) => product.id === imageManager.id) ?? imageManager} presentationId={dialog?.presentation?.id} request={request} cache={cache} onImagesChange={imagesChanged} onGeneralImagesEdited={() => setRetry((value) => value + 1)} onClose={() => setImageManager(null)} /> : null}{priceEditor ? <PriceDialog target={priceEditor} request={request} onSaved={() => { setPriceEditor(null); setRetry((value) => value + 1); showToast({ tone: "success", title: "Precio actualizado", detail: priceEditor.presentation ? "Se actualizó el precio de la presentación." : "Se actualizó el precio del producto." }); }} onClose={() => setPriceEditor(null)} /> : null}{movement ? <MovementsDialog request={request} product={movement.product} presentation={movement.presentation} variant={movement.variant} onClose={() => setMovement(null)} /> : null}
  </div>;
}

function ProductImage({ src, alt, className = "h-12 w-10", fit = "cover" }: { src: string | null; alt: string; className?: string; fit?: "cover" | "contain" }) { return src ? <img src={src} alt={alt} className={className + " aspect-square rounded-lg bg-pw-brand-soft " + (fit === "contain" ? "object-contain" : "object-cover")} /> : <span aria-hidden="true" className={className + " grid place-items-center rounded-lg bg-pw-brand-soft text-pw-brand-deep"}>✦</span>; }
function ProductsTable({ products, cache, group, expanded, toggle, onMovement, onProductMovement, onManageImages, onManagePrice }: { products: ProductDTO[]; cache: Record<number, ProductImageDTO[]>; group: GroupMode; expanded: string | null; toggle: (rowKey: string) => void; onMovement: (product: ProductDTO, presentation: Presentation, variant: Variant) => void; onProductMovement: (product: ProductDTO) => void; onManageImages: (product: ProductDTO) => void; onManagePrice: (product: ProductDTO, presentation?: Presentation) => void }) {
  const tableProducts = group === "presentation" ? products.flatMap((product) => product.presentations.map((presentation) => ({ product: { ...product, presentations: [presentation] }, rowKey: `${product.id}-${presentation.id}` }))) : products.map((product) => ({ product, rowKey: String(product.id) }));
  return <div className="overflow-x-auto rounded-xl border border-pw-line bg-white"><table aria-label="Productos agrupados por producto, con sus presentaciones y disponibilidad." className="w-full min-w-[1100px] table-fixed border-collapse text-left text-sm"><caption className="sr-only">Productos agrupados por producto, con sus presentaciones y disponibilidad.</caption><colgroup><col className="w-[22%]" /><col className="w-[7%]" /><col className="w-[10%]" /><col className="w-[10%]" /><col className="w-[14%]" /><col className="w-[6%]" /><col className="w-[8%]" /><col className="w-[7%]" /><col className="w-[8%]" /><col className="w-[8%]" /></colgroup><thead className="bg-pw-brand-soft text-[0.8125rem] uppercase text-pw-ink"><tr>{["Producto", "Código", "Categoría", "Subcategoría", "Presentaciones", "Tallas", "Precio", "Disponible", "Estado", ""].map((header) => <th key={header} scope="col" className={"border-b border-pw-brand/35 px-4 py-3.5 font-extrabold " + (["Código", "Tallas", "Precio", "Disponible"].includes(header) ? "text-center " : "")}>{header}</th>)}</tr></thead><tbody className="divide-y divide-pw-line">{tableProducts.map(({ product, rowKey }) => { const totals = productTotals(product); const state = productAvailability(product); const isExpanded = expanded === rowKey;
    const presentation = group === "presentation" ? product.presentations[0] : undefined;
    const primaryImage = presentation ? cache[presentation.id]?.find((image) => image.isPrimary) : undefined;
    const imageUrl = presentation ? presentation.primaryImageUrl : product.primaryImageUrl;
    const thumbnail = primaryImage?.thumbnailUrl ?? imageUrl;
    const imageName = presentation?.name ? product.name + " · " + presentation.name : product.name;
    return <Fragment key={rowKey}><tr key={rowKey}><td className="max-w-0 overflow-hidden px-4 py-3"><div className="flex min-w-0 items-center gap-2.5"><button aria-label={"Ver detalles de " + product.name} aria-expanded={isExpanded} aria-controls={"product-details-" + rowKey} title={isExpanded ? "Ocultar detalles" : "Ver detalles"} type="button" className="group grid h-9 w-9 shrink-0 place-items-center rounded-full border border-pw-line bg-pw-canvas text-pw-muted transition-colors hover:border-pw-brand hover:bg-pw-brand-soft hover:text-pw-brand-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pw-brand/40 active:scale-95" onClick={() => toggle(rowKey)}><ChevronIcon expanded={isExpanded} /></button>{thumbnail ? <ZoomableImage src={thumbnail} previewSrc={primaryImage?.webUrl ?? imageUrl ?? thumbnail} name={imageName} thumbnailAlt={"Imagen de " + product.name} className="h-10 w-10 shrink-0 rounded-lg bg-pw-brand-soft" /> : <ProductImage src={null} alt="" className="h-10 w-10 shrink-0" />}<span className="min-w-0 flex-1"><strong className="block max-w-[10rem] truncate" title={product.name}>{product.name}</strong><span className="block max-w-[10rem] truncate text-xs text-pw-muted" title={product.supplierProductCode}>{product.supplierProductCode}</span></span></div></td><td className="px-4 py-3 text-center font-semibold text-pw-muted">{product.code}</td><td className="px-4 py-3">{text(product.categoryName, "Sin categoría")}</td><td className="px-4 py-3">{text(product.subcategoryName, "Sin subcategoría")}</td><td className="px-4 py-3"><button type="button" className="font-extrabold text-pw-brand-deep underline underline-offset-2" onClick={() => toggle(rowKey)}>{productPresentationLabel(product.presentations.length)}</button><span className="mt-1 block truncate text-xs text-pw-muted">{product.presentations.map((p) => text(p.name)).join(" · ")}</span></td><td className="px-4 py-3 text-center">{productSizeCount(product)}</td><td className="px-4 py-3 text-center font-bold">{price(product)}</td><td className="px-4 py-3 text-center font-extrabold text-green-800">{totals.available}</td><td className="px-4 py-3"><StatusBadge tone={productAvailabilityTone(state)}>{productAvailabilityLabel(state)}</StatusBadge></td><td className="px-4 py-3"><ProductActionsMenu product={product} onMovements={onProductMovement} onManageImages={onManageImages} onManagePrice={() => onManagePrice(product, group === "presentation" ? product.presentations[0] : undefined)} /></td></tr>{isExpanded ? <tr id={"product-details-" + rowKey} key={rowKey + "-details"}><td colSpan={10} className="px-5 py-4"><div className="w-full space-y-5">{product.presentations.map((presentation) => <div key={presentation.id}><VariantTable product={product} presentation={presentation} onMovement={onMovement} /></div>)}</div></td></tr> : null}</Fragment>; })}</tbody></table></div>;
}

function ChevronIcon({ expanded }: { expanded: boolean }) {
  return <svg aria-hidden="true" className={"h-4 w-4 transition-transform duration-200 " + (expanded ? "rotate-180" : "")} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>;
}

function ProductActionsMenu({ product, onMovements, onManageImages, onManagePrice }: { product: ProductDTO; onMovements: (product: ProductDTO) => void; onManageImages: (product: ProductDTO) => void; onManagePrice: () => void }) {
  const [open, setOpen] = useState(false); const [position, setPosition] = useState({ top: 0, left: 0 }); const menuRef = useRef<HTMLDivElement>(null); const popupRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!open) return undefined; const closeOnOutsideClick = (event: MouseEvent) => { if (!menuRef.current?.contains(event.target as Node) && !popupRef.current?.contains(event.target as Node)) setOpen(false); }; const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); }; const closeOnScroll = () => setOpen(false); document.addEventListener("mousedown", closeOnOutsideClick); document.addEventListener("keydown", closeOnEscape); window.addEventListener("scroll", closeOnScroll, true); window.addEventListener("resize", closeOnScroll); return () => { document.removeEventListener("mousedown", closeOnOutsideClick); document.removeEventListener("keydown", closeOnEscape); window.removeEventListener("scroll", closeOnScroll, true); window.removeEventListener("resize", closeOnScroll); }; }, [open]);
  const toggleMenu = (event: { currentTarget: HTMLButtonElement }) => { if (!open) { const rect = event.currentTarget.getBoundingClientRect(); const above = rect.bottom + 160 > window.innerHeight && rect.top >= 160; setPosition({ top: above ? rect.top - 152 : rect.bottom + 8, left: Math.max(8, Math.min(rect.right - 208, window.innerWidth - 216)) }); } setOpen((value) => !value); };
  const choose = (action: (product: ProductDTO) => void) => { setOpen(false); action(product); };
  return <div ref={menuRef} className="relative flex justify-center"><button type="button" aria-label={"Acciones de " + product.name} aria-expanded={open} aria-haspopup="menu" title="Abrir acciones" className="grid h-10 w-10 place-items-center rounded-lg border border-pw-line text-pw-ink transition-colors hover:border-pw-brand hover:bg-pw-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pw-brand/40" onClick={toggleMenu}><svg aria-hidden="true" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M12 5.5h.01M12 12h.01M12 18.5h.01" /></svg></button>{open ? createPortal(<div ref={popupRef} role="menu" aria-label={"Acciones de " + product.name} style={{ top: position.top, left: position.left }} className="fixed z-50 w-52 rounded-xl border border-pw-line bg-white p-1.5 shadow-xl"><button type="button" role="menuitem" className="flex min-h-10 w-full items-center rounded-lg px-3 text-left text-sm font-bold text-pw-ink hover:bg-pw-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pw-brand/40" onClick={() => choose(onMovements)}>Ver movimientos</button><button type="button" role="menuitem" className="flex min-h-10 w-full items-center rounded-lg px-3 text-left text-sm font-bold text-pw-ink hover:bg-pw-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pw-brand/40" onClick={() => choose(onManageImages)}>Gestionar imágenes</button><button type="button" role="menuitem" className="flex min-h-10 w-full items-center rounded-lg px-3 text-left text-sm font-bold text-pw-ink hover:bg-pw-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pw-brand/40" onClick={() => { setOpen(false); onManagePrice(); }}>Modificar precio</button></div>, document.body) : null}</div>;
}

function ProductImagesDialog({
  product, presentationId, request, cache, onImagesChange, onGeneralImagesEdited, onClose,
}: {
  product: ProductDTO;
  presentationId?: number;
  request: RequestFn;
  cache: Record<number, ProductImageDTO[]>;
  onImagesChange: (id: number, images: ProductImageDTO[]) => void;
  onGeneralImagesEdited: () => void;
  onClose: () => void;
}) {
  const presentation = product.presentations.find((item) => item.id === presentationId);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => closeRef.current?.focus(), []);
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) onClose();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/55 sm:p-6" role="presentation"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={"Gestionar imágenes de " + product.name}
        className="flex h-dvh w-full max-w-6xl flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[calc(100dvh-3rem)] sm:rounded-2xl sm:border sm:border-pw-line">
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-pw-line px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold text-pw-ink sm:text-xl">Gestionar imágenes</h2>
            <p className="mt-1 break-words text-sm text-pw-muted">{product.name}{presentation ? " · " + text(presentation.name) : ""}</p>
          </div>
          <button ref={closeRef} type="button" aria-label="Cerrar gestión de imágenes"
            onClick={onClose} className="grid size-11 shrink-0 place-items-center rounded-lg border border-pw-line text-xl text-pw-ink hover:bg-pw-canvas">×</button>
        </header>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain bg-pw-canvas p-3 sm:space-y-5 sm:p-6">
          {!presentation ? <ProductPresentationImages key={product.id + "-general"} request={request} productId={product.id} presentationId={null} presentationName="Producto" onImagesEdited={onGeneralImagesEdited} /> : null}
          {(presentation ? [presentation] : product.presentations).map((presentation) => <ProductPresentationImages key={presentation.id} request={request} productId={product.id} presentationId={presentation.id} presentationName={text(presentation.name)} initialImages={cache[presentation.id]} onImagesChange={onImagesChange} />)}
        </div>
      </div>
    </div>
  );
}
function editableSalePrice(target: { presentations: Presentation[] }) {
  const values = target.presentations.flatMap((presentation) => presentation.sizes.map((variant) => variant.discountedSalePrice ?? variant.salePrice));
  return values.length > 0 && values.every((value) => value === values[0]) ? String(values[0]) : "";
}

function PriceDialog({ target, request, onSaved, onClose }: { target: { product: ProductDTO; presentation?: Presentation }; request: RequestFn; onSaved: () => void; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const [value, setValue] = useState(() => editableSalePrice(target.presentation ? { presentations: [target.presentation] } : target.product));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => closeRef.current?.focus(), []);
  useEffect(() => { const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); }; document.addEventListener("keydown", closeOnEscape); return () => document.removeEventListener("keydown", closeOnEscape); }, [onClose]);
  const scopeLabel = target.presentation ? "Presentación " + text(target.presentation.name) : "Producto completo";
  const variantCount = target.presentation ? target.presentation.sizes.length : target.product.presentations.reduce((total, presentation) => total + presentation.sizes.length, 0);
  const path = target.presentation ? "/api/v1/products/" + target.product.id + "/presentations/" + target.presentation.id + "/price" : "/api/v1/products/" + target.product.id + "/price";
  const save = async (event: { preventDefault: () => void }) => {
    event.preventDefault();
    const salePrice = Number(value);
    if (!Number.isFinite(salePrice) || salePrice <= 0) {
      setError("El precio debe ser mayor que cero.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await request(path, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ salePrice }) });
      if (!response.ok) throw new Error(await detail(response, "No se pudo actualizar el precio."));
      onSaved();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo actualizar el precio.");
    } finally {
      setSaving(false);
    }
  };
  return <div className="fixed inset-0 z-[60] grid place-items-center bg-black/45 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><div role="dialog" aria-modal="true" aria-label="Modificar precio" className="w-full max-w-lg overflow-hidden rounded-2xl border border-pw-line bg-white shadow-2xl"><header className="flex items-start justify-between gap-4 border-b border-pw-line px-5 py-4"><div className="flex min-w-0 items-center gap-3"><ProductImage alt={"Imagen de " + target.product.name} src={target.product.primaryImageUrl} className="h-12 w-12 shrink-0" /><div className="min-w-0"><p className="text-xs font-extrabold uppercase tracking-[0.08em] text-pw-muted">Catálogo</p><h2 className="mt-1 text-lg font-extrabold text-pw-ink">Modificar precio</h2><p className="mt-1 truncate text-sm text-pw-muted">{target.product.name}</p></div></div><button ref={closeRef} type="button" aria-label="Cerrar modificación de precio" className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-pw-line text-xl text-pw-ink" onClick={onClose}>×</button></header><form className="space-y-5 p-5" onSubmit={save}><div className="rounded-xl bg-pw-canvas p-4"><p className="font-extrabold text-pw-ink">{scopeLabel}</p><p className="mt-1 text-sm text-pw-muted">Se actualizarán {variantCount} {variantCount === 1 ? "variante" : "variantes"}.</p></div><label htmlFor="product-price" className="grid gap-1.5 text-sm font-extrabold text-pw-ink">Nuevo precio<div className="relative"><span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center font-extrabold text-pw-muted">C$</span><input id="product-price" aria-label="Nuevo precio" type="number" min="0.01" step="0.01" value={value} disabled={saving} onChange={(event) => setValue(event.target.value)} className="min-h-11 w-full rounded-lg border border-pw-line px-3 pl-10 text-base font-semibold focus:border-pw-brand focus:outline-none focus:ring-2 focus:ring-pw-brand/20" /></div></label>{value === "" && !error ? <p className="-mt-3 text-xs text-pw-muted">Las variantes tienen precios distintos. Define el nuevo precio para todas.</p> : null}{error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">{error}</p> : null}<div className="flex justify-end gap-2"><button type="button" className="min-h-11 rounded-lg border border-pw-line px-4 text-sm font-extrabold text-pw-ink" onClick={onClose}>Cancelar</button><button type="submit" className="min-h-11 rounded-lg bg-pw-brand px-4 text-sm font-extrabold text-white disabled:cursor-not-allowed disabled:opacity-60" disabled={saving}>{saving ? "Guardando…" : "Guardar precio"}</button></div></form></div></div>;
}

function VariantTable({ product, presentation, onMovement, label }: { product: ProductDTO; presentation: Presentation; onMovement: (product: ProductDTO, presentation: Presentation, variant: Variant) => void; label?: string }) {
  return <div className="w-full overflow-x-auto rounded-lg border border-pw-line"><table aria-label={"Variantes de " + (label ?? product.name)} className="w-full text-left text-sm"><thead className="bg-pw-brand-soft text-xs uppercase text-pw-muted"><tr>{["Presentación", "Talla", "Costo unitario", "Precio", "Disponible", "Reservado", "Acciones"].map((header, index) => <th key={header} className={"px-3 py-2.5 font-extrabold " + (index > 1 ? "text-center" : "")}>{header}</th>)}</tr></thead><tbody className="divide-y divide-pw-line">{presentation.sizes.map((variant) => <tr key={variant.id}><td className="px-3 py-2.5 font-extrabold">{text(presentation.name)}</td><td className="px-3 py-2.5 font-extrabold">{text(variant.sizeName, "Sin definir")}</td><td className="px-3 py-2.5 text-center">{formatProductPrice(variant.unitCostNio)}</td><td className="px-3 py-2.5 text-center">{formatProductPrice(variant.discountedSalePrice ?? variant.salePrice)}</td><td className="px-3 py-2.5 text-center font-bold text-green-800">{variant.availableQuantity}</td><td className="px-3 py-2.5 text-center font-bold text-amber-800">{variant.reservedQuantity}</td><td className="px-3 py-2.5 text-center"><button type="button" aria-label={"Ver movimientos de " + text(presentation.name) + " · " + text(variant.sizeName, "Sin definir")} className="whitespace-nowrap rounded-lg border border-pw-line px-2.5 py-2 text-xs font-extrabold text-pw-ink" onClick={() => onMovement(product, presentation, variant)}>Ver movimientos</button></td></tr>)}</tbody></table></div>;
}
function ProductGrid({ products, group, cache, onVariants }: { products: ProductDTO[]; group: GroupMode; cache: Record<number, ProductImageDTO[]>; onVariants: (product: ProductDTO, presentation?: Presentation) => void }) {
  const items = group === "product" ? products.map((product) => ({ product, presentation: undefined })) : products.flatMap((product) => product.presentations.map((presentation) => ({ product, presentation })));
  return <section aria-label="Catálogo en cuadrícula" className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-8">{items.map(({ product, presentation }) => <GridCard key={presentation ? String(product.id) + "-" + presentation.id : product.id} product={product} presentation={presentation} cache={cache} onVariants={onVariants} />)}</section>;
}
function GridCard({ product, presentation, cache, onVariants }: { product: ProductDTO; presentation?: Presentation; cache: Record<number, ProductImageDTO[]>; onVariants: (product: ProductDTO, presentation?: Presentation) => void }) {
  const presentationName = presentation?.name?.trim(); const accessibleTitle = presentation ? presentationName || `${product.name} · ${product.code}` : product.name; const item = presentation ? { ...product, presentations: [presentation] } : product; const lowest = lowestPrice(item);
  const displayPrice = lowest ? formatProductPrice(lowest.current) : "Sin precio";
  const regularPrice = lowest && lowest.regular > lowest.current ? formatProductPrice(lowest.regular) : null;
  const title = `${product.code} - ${displayPrice}`; const image = presentation ? cache[presentation.id]?.find((current) => current.isPrimary)?.thumbnailUrl ?? presentation.primaryImageUrl : imageFor(product, cache); const availableSizes = [...new Set(item.presentations.flatMap((current) => current.sizes.filter((size) => size.availableQuantity > 0).map((size) => size.sizeName?.trim() || "Talla única")))];
  return <article aria-label={"Producto " + accessibleTitle} className="group overflow-hidden rounded-xl border border-pw-line bg-white shadow-sm"><button type="button" aria-label={"Ver variantes de " + accessibleTitle} className="relative block aspect-[4/5] w-full cursor-pointer bg-pw-brand-soft focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pw-brand" onClick={() => onVariants(product, presentation)}><ProductImage src={image} alt={"Imagen de " + accessibleTitle} className="h-full w-full rounded-none" fit="contain" /><span className="absolute right-2 top-2 rounded-full bg-white/95 px-2 py-1 text-[0.6875rem] font-extrabold text-pw-brand-deep shadow-sm">{productAvailabilityLabel(productAvailability(item))}</span></button><div className="p-2.5"><h3 className="truncate text-sm font-extrabold text-pw-ink" title={title}>{product.code} <span className="text-pw-muted">-</span> <span className="text-pw-brand-deep">{displayPrice}</span></h3>
      {regularPrice ? (
        <p className="text-xs text-pw-muted">
          <span className="sr-only">Precio normal: </span>
          <s>{regularPrice}</s>
        </p>
      ) : null}
      {presentationName ? <p className="truncate text-xs text-pw-ink" title={presentationName}>{presentationName}</p> : null}<p className="mt-0.5 text-xs font-medium leading-snug text-pw-ink" title={availableSizes.join(" · ")}>Tallas: {availableSizes.length ? availableSizes.join(" · ") : "Sin disponibilidad"}</p></div></article>;
}
function VariantsDialog({ item, request, onColorSaved, onManageImages, onClose, onMovement }: {
  request: RequestFn; onColorSaved: (productId: number, presentationId: number, colorId: number | null) => void; item: { product: ProductDTO; presentation?: Presentation }; onManageImages: () => void; onClose: () => void; onMovement: (product: ProductDTO, presentation: Presentation, variant: Variant) => void }) {
  const ref = useRef<HTMLButtonElement>(null); const presentations = item.presentation ? [item.presentation] : item.product.presentations; useEffect(() => ref.current?.focus(), []);
  const manageImagesButton = <button type="button" onClick={onManageImages} className="min-h-11 rounded-lg border border-pw-line px-3 text-sm font-extrabold text-pw-ink hover:bg-pw-canvas focus-visible:outline-2 focus-visible:outline-pw-brand">Gestionar imágenes</button>;
  return <div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><div role="dialog" aria-modal="true" aria-label={"Variantes de " + (item.presentation ? text(item.presentation.name) : item.product.name)} className="max-h-[90dvh] w-full max-w-5xl overflow-y-auto rounded-2xl border border-pw-line bg-white shadow-2xl"><header className="flex items-start justify-between gap-4 border-b border-pw-line px-5 py-4"><div className="flex min-w-0 flex-1 items-center gap-3"><ProductImage src={item.presentation?.primaryImageUrl ?? item.product.primaryImageUrl} alt={"Imagen de " + (item.presentation ? text(item.presentation.name) : item.product.name)} className="h-14 w-14 shrink-0" /><div className="min-w-0 flex-1"><h2 title={"Variantes de " + (item.presentation ? text(item.presentation.name) : item.product.name)} className="truncate whitespace-nowrap text-lg font-extrabold text-pw-ink">Variantes de {item.presentation ? text(item.presentation.name) : item.product.name}</h2><p title={"Proveedor: " + text(item.product.supplierProductCode, "Sin código") + " · Tienda: " + item.product.code} className="mt-1 truncate text-xs text-pw-muted">Proveedor: {text(item.product.supplierProductCode, "Sin código")} · Tienda: {item.product.code}</p></div></div><button ref={ref} type="button" aria-label="Cerrar variantes" className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-pw-line text-xl text-pw-ink" onClick={onClose}>×</button></header><div className="space-y-4 p-4 sm:p-5">
    {!item.presentation ? manageImagesButton : null}
    {presentations.map((presentation) => <section key={presentation.id} className="space-y-2">
    <div className="flex flex-wrap gap-2">
      <PresentationColorEditor request={request} productId={item.product.id} presentationId={presentation.id}
        colorId={presentation.colorId} onSaved={(colorId) => onColorSaved(item.product.id, presentation.id, colorId)} />
      {item.presentation ? manageImagesButton : null}
    </div>
    <VariantTable product={item.product} presentation={presentation} label={item.presentation ? text(item.presentation.name) : undefined} onMovement={onMovement} />
  </section>)}</div></div></div>;
}
const movementTypes: Record<string, string> = { PurchaseReceived: "Recepción de compra", PurchaseShortage: "Faltante de compra", PurchaseSurplus: "Sobrante de compra", Sale: "Venta", SaleCancelled: "Venta cancelada", Adjustment: "Ajuste", Return: "Devolución" };
const buckets: Record<string, string> = { External: "Externo", Available: "Disponible", Reserved: "Reservado", Unavailable: "No disponible", Damaged: "Dañado" };
function translate(value: string | null | undefined, values: Record<string, string>) { return value ? values[value] ?? value : "—"; }
function MovementsDialog({ request, product, presentation, variant, onClose }: { request: RequestFn; product: ProductDTO; presentation?: Presentation; variant?: Variant; onClose: () => void }) {
  const [items, setItems] = useState<ProductInventoryMovementDTO[] | null>(null); const [error, setError] = useState<string | null>(null); const movementPath = variant ? "/api/v1/products/" + product.id + "/variants/" + variant.id + "/inventory-movements" : "/api/v1/products/" + product.id + "/inventory-movements";
  useEffect(() => { let active = true; void request(movementPath).then(async (response) => { if (!response.ok) throw new Error(await detail(response, "No se pudieron cargar los movimientos.")); return response.json(); }).then((result) => { if (active) setItems(result as ProductInventoryMovementDTO[]); }).catch((caught) => { if (active) setError(caught instanceof Error ? caught.message : "No se pudieron cargar los movimientos."); }); return () => { active = false; }; }, [movementPath, request]);
  const context = variant ? <><span><span className="mr-1 text-pw-muted">Presentación</span>{text(presentation?.name)}</span><span><span className="mr-1 text-pw-muted">Talla</span>{text(variant.sizeName, "Sin definir")}</span></> : <span><span className="mr-1 text-pw-muted">Producto</span>{product.name}</span>;
  return <div className="fixed inset-0 z-[60] grid place-items-center bg-black/45 p-4" role="presentation"><div role="dialog" aria-modal="true" aria-label="Movimientos de inventario" className="max-h-[85dvh] w-full max-w-5xl overflow-y-auto rounded-2xl border border-pw-line bg-white shadow-2xl"><header className="flex items-start justify-between gap-4 border-b border-pw-line px-5 py-4"><div><h2 className="text-lg font-extrabold text-pw-ink">Movimientos de inventario</h2><p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm font-semibold text-pw-muted">{context}</p></div><button type="button" aria-label="Cerrar movimientos" className="grid h-10 w-10 place-items-center rounded-lg border border-pw-line text-xl text-pw-ink" onClick={onClose}>×</button></header><div className="p-5">{error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p> : items === null ? <p className="text-sm text-pw-muted">Cargando movimientos…</p> : <div className="overflow-x-auto rounded-lg border border-pw-line"><table className="w-full text-left text-sm"><thead className="bg-pw-brand-soft text-xs uppercase text-pw-muted"><tr>{["Fecha", "Tipo", "Origen", "Destino", "Variante", "Cantidad", "Comentario"].map((header) => <th key={header} className="px-3 py-2.5 font-extrabold">{header}</th>)}</tr></thead><tbody className="divide-y divide-pw-line">{items.map((entry) => <tr key={entry.id}><td className="whitespace-nowrap px-3 py-2.5">{new Intl.DateTimeFormat("es-NI", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(new Date(entry.movementDate))}</td><td className="px-3 py-2.5">{translate(entry.inventoryMovementTypeName, movementTypes)}</td><td className="px-3 py-2.5">{translate(entry.fromStockBucketName, buckets)}</td><td className="px-3 py-2.5">{translate(entry.toStockBucketName, buckets)}</td><td className="px-3 py-2.5">{presentation ? text(presentation.name) + " · " + text(entry.sizeName, "Sin definir") : [entry.variant, entry.sizeName].filter(Boolean).join(" · ") || "—"}</td><td className="px-3 py-2.5 text-center font-bold">{entry.quantity}</td><td className="px-3 py-2.5">{entry.comments ?? "—"}</td></tr>)}</tbody></table></div>}</div></div></div>;
}
async function exportProducts(request: RequestFn, filters: ProductFilters, setBusy: (value: boolean) => void, showToast: ReturnType<typeof useToast>["showToast"]) { setBusy(true); try { const response = await request("/api/v1/products/export?" + query(filters)); if (!response.ok) { showToast({ tone: "error", title: "No pudimos exportar los productos", detail: await detail(response, "Intenta nuevamente en unos segundos.") }); return; } const url = URL.createObjectURL(await response.blob()); const link = document.createElement("a"); link.href = url; link.download = "productos.xlsx"; document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url); } catch { showToast({ tone: "error", title: "No pudimos exportar los productos", detail: "Intenta nuevamente en unos segundos." }); } finally { setBusy(false); } }
