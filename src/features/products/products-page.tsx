import { RecommendationReview, recommendationLimit, type RecommendedPresentation } from "./recommendation-review";
import { CatalogPublicationDialog, type CatalogPublicationTarget } from "./catalog-publication-dialog";
import { ProductColorFilter } from "./product-color-filter";
import { ColorsEditor } from "./colors-editor";
import { NewCollectionEditor } from "./new-collection-editor";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ChangeEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/auth-provider";
import { usePageActions } from "../../shared/layout/page-actions-context";
import { FilterBar } from "../../shared/ui/filter-bar";
import { Pagination } from "../../shared/ui/pagination";
import { EmptyState, ErrorState, LoadingState } from "../../shared/ui/screen-state";
import { SelectControl } from "../../shared/ui/select-control";
import { StatusBadge } from "../../shared/ui/status-badge";
import { useToast } from "../../shared/ui/toast-context";
import { PresentationColorEditor } from "./presentation-color-editor";
import { buildProductsPath, defaultProductFilters, formatProductPrice, productAvailability, productAvailabilityLabel, productAvailabilityTone, productTotals, type PaginatedProducts, type ProductCategory, type ProductColor, type ProductDTO, type ProductFilters, type ProductImageDTO, type ProductInventoryHistoryDTO, type ProductInventoryMovementDTO, type ProductSize, type ProductSubcategory } from "./product-types";
import { ProductPhotoGallery, type ProductPhotoTarget } from "./product-photo-gallery";
import type { RequestFn } from "./product-images-api";

type Presentation = ProductDTO["presentations"][number];
type Variant = Presentation["sizes"][number];
type ProductActions = {
  recommendationControl?: (product: ProductDTO, presentation: Presentation) => ReactNode;
  onVariants: (product: ProductDTO, presentation?: Presentation) => void;
  onCatalogPublication?: (product: ProductDTO) => void;
  onProductMovement: (product: ProductDTO, presentation?: Presentation) => void;
  onManageImages: (product: ProductDTO, presentation?: Presentation) => void;
  onManagePrice: (product: ProductDTO, presentation?: Presentation) => void;
  onViewPhotos: (target: ProductPhotoTarget) => void;
};
type GroupMode = "product" | "presentation";
const filterNameOrder = new Intl.Collator("es", { sensitivity: "base" });
function compareFilterNames(a: { name: string }, b: { name: string }) {
  return filterNameOrder.compare(a.name, b.name);
}

type ProductError = { detail: string; forbidden: boolean };

function fromParams(params: URLSearchParams): ProductFilters {
  const page = Number(params.get("page")), pageSize = Number(params.get("pageSize"));
  const published = params.get("isPublishedInCatalog");
  return { ...defaultProductFilters, page: Number.isInteger(page) && page > 0 ? page : 1, pageSize: Number.isInteger(pageSize) && pageSize > 0 ? Math.min(pageSize, 100) : defaultProductFilters.pageSize, availability: params.get("availability") ?? defaultProductFilters.availability, codeDescending: (params.get("codeDescending") ?? String(defaultProductFilters.codeDescending)) === "true", code: params.get("code") ?? "", categoryId: params.get("categoryId") ?? "", subcategoryId: params.get("subcategoryId") ?? "", sizeId: params.get("sizeId") ?? "", isPublishedInCatalog: published === "true" || published === "false" ? published : "", colorIds: [...new Set(params.getAll("colorIds").filter(id => /^\d{1,10}$/.test(id) && Number(id) > 0 && Number(id) <= 2147483647).map(id => String(Number(id))))] };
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
function productCover(product: ProductDTO, cache: Record<number, ProductImageDTO[]>, presentation?: Presentation) {
  const coverImage = (presentation ? [presentation] : product.presentations)
    .flatMap(item => cache[item.id] ?? []).find(image => image.isPrimary);
  const cover = coverImage?.thumbnailUrl ?? (presentation ? presentation.primaryImageUrl :
    product.primaryImageUrl ?? product.presentations[0]?.primaryImageUrl) ?? null;
  return { cover, coverImage };
}

export function ProductsPage() {
  const { request, session } = useAuth(); const { showToast } = useToast(); const { setAction, setHeading } = usePageActions();
  const [params, setParams] = useSearchParams(); const filters = useMemo(() => fromParams(params), [params]);
  const [products, setProducts] = useState<PaginatedProducts | null>(null); const [categories, setCategories] = useState<ProductCategory[]>([]); const [subcategories, setSubcategories] = useState<ProductSubcategory[]>([]); const [sizes, setSizes] = useState<ProductSize[]>([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState<ProductError | null>(null); const [retry, setRetry] = useState(0); const [view, setView] = useState<"table" | "grid">("grid"); const [group, setGroup] = useState<GroupMode>("presentation"); const [cache, setCache] = useState<Record<number, ProductImageDTO[]>>({}); const [dialog, setDialog] = useState<{ product: ProductDTO; presentation?: Presentation } | null>(null); const [movement, setMovement] = useState<{ product: ProductDTO; presentation?: Presentation; variant?: Variant } | null>(null); const [priceEditor, setPriceEditor] = useState<{ product: ProductDTO; presentation?: Presentation } | null>(null); const [code, setCode] = useState(filters.code); const [pageSizeDraft, setPageSizeDraft] = useState(String(filters.pageSize)); const [exporting, setExporting] = useState(false); const requestId = useRef(0);
  const [colors, setColors] = useState<ProductColor[] | null>();
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [gallery, setGallery] = useState<ProductPhotoTarget | null>(null);
  const [publication, setPublication] = useState<CatalogPublicationTarget | null>(null);
  const [selectingRecommendations, setSelectingRecommendations] = useState(false);
  const [recommendations, setRecommendations] = useState<RecommendedPresentation[]>([]);
  const [reviewingRecommendations, setReviewingRecommendations] = useState(false);
  function removeRecommendation(id: number) {
    setRecommendations(current => current.filter(item => item.id !== id));
  }
  function recommendationControl(product: ProductDTO, presentation: Presentation) {
    const checked = recommendations.some(item => item.id === presentation.id);
    const sizes = productSizeNames({ ...product, presentations: [presentation] }, true);
    const unavailable = !product.isPublishedInCatalog || sizes.length === 0;
    const disabled = !checked && (unavailable || recommendations.length >= recommendationLimit);
    return <label className="flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold has-checked:bg-pw-brand-soft has-disabled:text-pw-muted">
      <input type="checkbox" checked={checked} disabled={disabled} className="size-4 shrink-0 accent-pw-brand focus-visible:outline-2 focus-visible:outline-pw-brand"
        aria-label={`Seleccionar ${product.code}${presentation.name ? ` · ${presentation.name}` : ""}`}
        onChange={event => {
          if (!event.target.checked) {
            removeRecommendation(presentation.id);
            return;
          }
          const { cover } = productCover(product, cache, presentation);
          setRecommendations(current => [...current, { id: presentation.id, code: product.code, name: presentation.name, imageUrl: cover, sizes }]);
        }} />
      <span className="min-w-0 wrap-break-word">{presentation.name || "Seleccionar"}{unavailable && !checked && (
        <small className="block">{product.isPublishedInCatalog ? "Sin stock" : "Sin publicar"}</small>
      )}</span>
    </label>;
  }
  const productActions: ProductActions = {
    recommendationControl: selectingRecommendations ? recommendationControl : undefined,
    onVariants: (product, presentation) => setDialog({ product, presentation }),
    onCatalogPublication: session?.user.roles.includes("Admin") ? (product) =>
      setPublication({ kind: "products", id: product.id, publish: !product.isPublishedInCatalog }) : undefined,
    onProductMovement: (product, presentation) => setMovement({ product, presentation }),
    onManageImages: (product, presentation) => {
      const start = presentation ? undefined : null;
      setGallery({ product, presentationId: presentation?.id, startInManagement: true,
        initialScope: start, ...productCover(product, cache, presentation) });
    },
    onManagePrice: (product, presentation) => setPriceEditor({ product, presentation }),
    onViewPhotos: setGallery,
  };
  useEffect(() => { setHeading({ title: "Productos", breadcrumbs: "Inventario" }); return () => setHeading(null); }, [setHeading]);
  const canEditColors = session?.user.roles.includes("Admin");
  useEffect(() => {
    const exportLabel = exporting ? "Preparando Excel…" : "Descargar Excel";
    setAction(<div className="pw-products-header-actions flex items-center gap-2">
      <NewCollectionEditor request={request} />
      <button type="button" aria-label="Seleccionar para compartir" title="Seleccionar para compartir"
        aria-pressed={selectingRecommendations}
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg border border-pw-line bg-white text-sm font-bold text-pw-ink hover:bg-pw-canvas focus-visible:outline-2 focus-visible:outline-pw-brand aria-pressed:border-pw-brand aria-pressed:bg-pw-brand-soft lg:w-auto lg:px-3"
        onClick={() => {
          if (!selectingRecommendations) setGroup("presentation");
          setSelectingRecommendations(!selectingRecommendations);
        }}>
        <span className="hidden lg:inline">Seleccionar para compartir</span>
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 lg:hidden" fill="none" stroke="currentColor"
          strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="m10 13 4-4m-5 7-2 2a3.5 3.5 0 0 1-5-5l4-4a3.5 3.5 0 0 1 5 0m2-1 2-2a3.5 3.5 0 0 1 5 5l-4 4a3.5 3.5 0 0 1-5 0" />
        </svg>
      </button>
      {canEditColors && <ColorsEditor request={request} onSaved={color => setColors(current => [...(current ?? []).filter(item => item.id !== color.id), color].toSorted(compareFilterNames))} />}
      <button type="button" disabled={exporting} aria-label={exportLabel} aria-busy={exporting} title={exportLabel}
        className="grid size-11 shrink-0 place-items-center rounded-lg border border-pw-line bg-white text-pw-ink hover:bg-pw-canvas focus-visible:outline-2 focus-visible:outline-pw-brand disabled:opacity-60"
        onClick={() => void exportProducts(request, filters, setExporting, showToast)}>
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor"
          strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3v12m-4-4 4 4 4-4M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" />
        </svg>
      </button>
    </div>);
    return () => setAction(null);
  }, [canEditColors, exporting, filters, request, selectingRecommendations, setAction, showToast]);
  useEffect(() => setCode(filters.code), [filters.code]);
  useEffect(() => setPageSizeDraft(String(filters.pageSize)), [filters.pageSize]);
  useEffect(() => { if (code === filters.code) return undefined; const timer = window.setTimeout(() => setParams(query({ ...filters, code, availability: filters.availability, page: 1 })), 600); return () => window.clearTimeout(timer); }, [code, filters, setParams]);
  useEffect(() => {
    let active = true; const load = async (path: string) => { try { const response = await request(path); return response.ok ? await response.json() : null; } catch { return null; } };
    void Promise.all([load("/api/v1/categories"), load("/api/v1/sizes"), load("/api/v1/subcategories"), load("/api/v1/products/colors")]).then(([a, b, c, d]) => { if (!active) return; if (a) setCategories((a as ProductCategory[]).toSorted(compareFilterNames)); if (b) setSizes(b as ProductSize[]); if (c) setSubcategories(c as ProductSubcategory[]); setColors(current => current ?? (Array.isArray(d) ? (d as ProductColor[]).toSorted(compareFilterNames) : null)); }); return () => { active = false; };
  }, [request]);
  useEffect(() => {
    const current = ++requestId.current; const requestFilters = filters; setLoading(true); setError(null);
    void (async () => { try { const response = await request(buildProductsPath(requestFilters)); if (!response.ok) { if (current === requestId.current) setError({ detail: await detail(response, "No se pudieron cargar los productos."), forbidden: response.status === 403 }); return; } const result = await response.json() as PaginatedProducts; if (current === requestId.current) setProducts(result); } catch { if (current === requestId.current) setError({ detail: "No se pudieron cargar los productos.", forbidden: false }); } finally { if (current === requestId.current) setLoading(false); } })();
  }, [filters, params, request, retry]);
  const update = (next: ProductFilters) => { const nextParams = new URLSearchParams(query(next)); if (next.availability === "") nextParams.set("availability", ""); setParams(nextParams.toString()); };
  const applyPageSize = () => { const parsed = pageSizeDraft.trim() ? Number(pageSizeDraft) : Number.NaN; const pageSize = Number.isInteger(parsed) ? Math.min(100, Math.max(1, parsed)) : filters.pageSize; setPageSizeDraft(String(pageSize)); if (pageSize !== filters.pageSize) update({ ...filters, page: 1, pageSize }); };
  const filter = (key: keyof Pick<ProductFilters, "availability" | "categoryId" | "subcategoryId" | "sizeId" | "isPublishedInCatalog">) => (event: ChangeEvent<HTMLSelectElement>) => update({ ...filters, [key]: event.target.value, ...(key === "categoryId" ? { subcategoryId: "" } : {}), page: 1 });
  const clear = () => { setCode(""); update({ ...defaultProductFilters, codeDescending: filters.codeDescending }); };
  const activeFilters = Boolean(filters.availability || filters.code || filters.categoryId || filters.subcategoryId || filters.sizeId || filters.colorIds?.length || filters.isPublishedInCatalog);
  const subcategoryOptions = filters.categoryId ? subcategories.filter((item) => String(item.categoryId) === filters.categoryId) : subcategories;
  const imagesChanged = (id: number, images: ProductImageDTO[]) => { setCache((old) => ({ ...old, [id]: images })); const primary = images.find((image) => image.isPrimary)?.thumbnailUrl; if (!primary) { setRetry(value => value + 1); return; } setProducts((old) => old ? { ...old, items: old.items.map((product) => ({ ...product, primaryImageUrl: product.presentations.some((p) => p.id === id) ? primary : product.primaryImageUrl, presentations: product.presentations.map((p) => p.id === id ? { ...p, primaryImageUrl: primary } : p) })) } : old); };
  function colorSaved(productId: number, presentationId: number, colorId: number | null) {
    const updatePresentation = (presentation: Presentation) =>
      presentation.id === presentationId ? { ...presentation, colorId } : presentation;
    const updateProduct = (product: ProductDTO) =>
      product.id === productId ? { ...product, presentations: product.presentations.map(updatePresentation) } : product;
    setProducts(current => current && { ...current, items: current.items.map(updateProduct) });
    if (filters.colorIds?.length) setRetry(value => value + 1);
    setDialog(current => current && {
      product: updateProduct(current.product),
      presentation: current.presentation && updatePresentation(current.presentation),
    });
  }
  return <div className="space-y-5">
    <div className="space-y-2">
      <button type="button" aria-expanded={mobileFiltersOpen} aria-controls="product-filters"
        className="flex min-h-11 w-full items-center justify-between rounded-xl border border-pw-line bg-pw-surface px-4 text-sm font-extrabold text-pw-ink focus-visible:outline-2 focus-visible:outline-pw-brand md:hidden"
        onClick={() => setMobileFiltersOpen(open => !open)}>
        {mobileFiltersOpen ? "Ocultar filtros" : "Mostrar filtros"}
        <svg aria-hidden="true" viewBox="0 0 24 24" className={"size-4 " + (mobileFiltersOpen ? "rotate-180" : "")}
          fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      <div className={mobileFiltersOpen ? "" : "hidden md:block"}>
        <FilterBar id="product-filters" aria-label="Filtros de productos" onSubmit={(event) => event.preventDefault()}>
          <label className="grid min-w-36 flex-1 gap-1.5 text-xs font-extrabold text-pw-muted" htmlFor="product-code">Código<input id="product-code" type="search" inputMode="numeric" placeholder="Ej. 1042" value={code} onChange={(event) => setCode(event.target.value)} className="min-h-11 w-full min-w-0 rounded-lg border border-pw-line bg-white px-3 text-sm text-pw-ink" /></label>
          <label className="grid min-w-36 flex-1 gap-1.5 text-xs font-extrabold text-pw-muted" htmlFor="product-category">Categoría<SelectControl aria-label="Categoría" id="product-category" searchable searchPlaceholder="Buscar categoría…" value={filters.categoryId} options={[{ value: "", label: "Todas" }, ...categories.map((item) => ({ value: String(item.id), label: item.name }))]} onChange={filter("categoryId")} /></label>
          <label className="grid min-w-36 flex-1 gap-1.5 text-xs font-extrabold text-pw-muted" htmlFor="product-subcategory">Subcategoría<SelectControl aria-label="Subcategoría" id="product-subcategory" searchable searchPlaceholder="Buscar subcategoría…" value={filters.subcategoryId} options={[{ value: "", label: "Todas" }, ...subcategoryOptions.map((item) => ({ value: String(item.id), label: item.name }))]} onChange={filter("subcategoryId")} /></label>
          <label className="grid min-w-36 flex-1 gap-1.5 text-xs font-extrabold text-pw-muted" htmlFor="product-size">Talla<SelectControl aria-label="Talla" id="product-size" searchable searchPlaceholder="Buscar talla…" value={filters.sizeId} options={[{ value: "", label: "Todas" }, ...sizes.map((item) => ({ value: String(item.id), label: item.name }))]} onChange={filter("sizeId")} /></label>
          <label className="grid min-w-36 flex-1 gap-1.5 text-xs font-extrabold text-pw-muted" htmlFor="product-availability">Disponibilidad<SelectControl aria-label="Disponibilidad" id="product-availability" value={filters.availability} options={[{ value: "", label: "Todos" }, { value: "1", label: "Disponible" }, { value: "2", label: "Reservado" }, { value: "3", label: "No disponible" }]} onChange={filter("availability")} /></label>
          <ProductColorFilter colors={colors} selected={filters.colorIds ?? []}
            onChange={colorIds => update({ ...filters, colorIds, page: 1 })} />
          <label className="grid min-w-36 flex-1 gap-1.5 text-xs font-extrabold text-pw-muted" htmlFor="product-catalog">
            Catálogo
            <SelectControl id="product-catalog" aria-label="Catálogo" value={filters.isPublishedInCatalog ?? ""}
              options={[{ value: "", label: "Todos" }, { value: "true", label: "Publicado" }, { value: "false", label: "Sin publicar" }]}
              onChange={filter("isPublishedInCatalog")} />
          </label>
          {activeFilters ? <button type="button" onClick={clear} aria-label="Limpiar filtros" title="Limpiar filtros"
            className="grid size-11 shrink-0 place-items-center self-end rounded-lg border border-pw-line text-pw-ink hover:bg-pw-canvas focus-visible:outline-2 focus-visible:outline-pw-brand">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor"
              strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 11a9 9 0 1 1 2.6 7.4M3 5v6h6" />
            </svg>
          </button> : null}
        </FilterBar>
      </div>
    </div>
    {selectingRecommendations && <section aria-label="Selección para compartir"
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-pw-line bg-pw-surface px-3 py-2">
      <span role="status" className="text-sm text-pw-muted">
        {recommendations.length} de {recommendationLimit} presentaciones
      </span>
      <button type="button" aria-haspopup="dialog" disabled={!recommendations.length}
        className="min-h-11 rounded-lg bg-pw-ink px-3 text-sm font-bold text-pw-surface hover:opacity-85 focus-visible:outline-2 focus-visible:outline-pw-brand disabled:opacity-50"
        onClick={() => setReviewingRecommendations(true)}>Revisar selección</button>
    </section>}
    {reviewingRecommendations && <RecommendationReview items={recommendations} onRemove={removeRecommendation}
      onClose={() => setReviewingRecommendations(false)} />}
    {loading ? <LoadingState /> : null}{!loading && error?.forbidden ? <ErrorState title="Acceso restringido" description="No tienes permiso para ver los productos." /> : null}{!loading && error && !error.forbidden ? <ErrorState title="No pudimos cargar los productos" description={error.detail} onRetry={() => setRetry((value) => value + 1)} /> : null}
    {!loading && !error && products?.totalCount === 0 ? <EmptyState title={activeFilters ? "No hay productos que coincidan" : "Aún no hay productos"} description="Prueba con otros filtros o restablece los valores." /> : null}
    {!error && products && products.totalCount > 0 && <>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
        <p aria-live="polite" className="shrink-0 text-sm text-pw-muted">
          <strong className="font-extrabold tabular-nums text-pw-ink">{products.totalCount} {products.totalCount === 1 ? "producto" : "productos"}</strong>
        </p>
        <div className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 md:flex md:w-auto md:flex-wrap md:gap-2.5">
          <div className="min-w-0 max-[360px]:col-span-2 md:w-44 md:shrink-0">
            <SelectControl aria-label="Ordenar código" id="product-order" value={filters.codeDescending ? "desc" : "asc"}
              options={[{ value: "asc", label: "Menor a mayor" }, { value: "desc", label: "Mayor a menor" }]}
              onChange={event => update({ ...filters, codeDescending: event.target.value === "desc", page: 1 })} />
          </div>
          <div role="group" aria-label="Agrupar por"
            className="inline-flex shrink-0 gap-0.5 rounded-xl border border-pw-line bg-pw-canvas p-0.5 max-[360px]:col-span-2">
            {([{ value: "product", label: "Producto" }, { value: "presentation", label: "Presentación" }] as const).map(option =>
              <button key={option.value} type="button" aria-pressed={group === option.value} disabled={selectingRecommendations && option.value === "product"}
                className="min-h-11 flex-1 rounded-lg border border-transparent px-2.5 text-xs font-bold text-pw-muted hover:text-pw-ink focus-visible:outline-2 focus-visible:outline-pw-brand aria-pressed:border-pw-line aria-pressed:bg-pw-surface aria-pressed:text-pw-brand-deep disabled:opacity-40 sm:px-3"
                onClick={() => setGroup(option.value)}>{option.label}</button>)}
          </div>
          <ProductViewSwitcher view={view} onChange={setView} />
          <label className="flex min-h-11 shrink-0 items-center justify-between gap-2 rounded-lg border border-pw-line bg-pw-surface px-2.5 text-xs font-bold text-pw-muted" htmlFor="products-page-size">
            Por página
            <input aria-label="Productos por página" id="products-page-size" type="number" min={1} max={100} step={1}
              inputMode="numeric" value={pageSizeDraft} onChange={event => setPageSizeDraft(event.target.value)} onBlur={applyPageSize}
              onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }}
              className="min-h-9 w-12 rounded-md bg-pw-canvas px-1 text-center text-sm font-bold tabular-nums text-pw-ink focus-visible:outline-2 focus-visible:outline-pw-brand" />
          </label>
        </div>
      </div>
      {!loading && <>
        {view === "table"
          ? <ProductsTable products={products.items} cache={cache} group={group} {...productActions} />
          : <ProductGrid {...productActions} products={products.items} group={group} cache={cache} />}
        <Pagination page={products.page} totalPages={products.totalPages} appearance="panel"
          onPageChange={page => update({ ...filters, page })} />
      </>}
    </>}
    {publication && <CatalogPublicationDialog target={publication} request={request} onClose={() => setPublication(null)}
      onSaved={() => {
        setProducts(current => current && {
          ...current,
          items: current.items.map(item => item.id === publication.id ? { ...item, isPublishedInCatalog: publication.publish } : item),
        });
        setPublication(null);
        if (filters.isPublishedInCatalog) {
          if (filters.page > 1) update({ ...filters, page: 1 });
          else setRetry(value => value + 1);
        }
        showToast({ tone: "success", title: publication.publish ? "Producto publicado en el catálogo" : "Producto retirado del catálogo" });
      }} />}
    {gallery && <ProductPhotoGallery target={gallery} request={request} onImagesChange={imagesChanged} onGeneralImagesEdited={() => setRetry(value => value + 1)} onClose={() => setGallery(null)} />}
    {dialog ? <VariantsDialog item={dialog} request={request} cache={cache} onViewPhotos={setGallery} onColorSaved={colorSaved} onClose={() => setDialog(null)} onMovement={(product, presentation, variant) => { setDialog(null); setMovement({ product, presentation, variant }); }} /> : null}{priceEditor ? <PriceDialog target={priceEditor} request={request} onSaved={() => { setPriceEditor(null); setRetry((value) => value + 1); showToast({ tone: "success", title: "Precio actualizado", detail: priceEditor.presentation ? "Se actualizó el precio de la presentación." : "Se actualizó el precio del producto." }); }} onClose={() => setPriceEditor(null)} /> : null}{movement ? <MovementsDialog canViewOrders={session?.user.roles.includes("Admin") ?? false} request={request} product={movement.product} presentation={movement.presentation} variant={movement.variant} onClose={() => setMovement(null)} /> : null}
  </div>;
}

function ProductImage({ src, alt, className = "h-12 w-10", fit = "cover" }: { src: string | null; alt: string; className?: string; fit?: "cover" | "contain" }) { return src ? <img src={src} alt={alt} className={className + " aspect-square rounded-lg bg-pw-brand-soft " + (fit === "contain" ? "object-contain" : "object-cover")} /> : <span aria-hidden="true" className={className + " grid place-items-center rounded-lg bg-pw-brand-soft text-pw-brand-deep"}>✦</span>; }
function averageUnitCost(variants: Variant[]): number | null {
  const costs = variants.map(variant => variant.unitCostNio);
  if (!costs.length || !costs.every(cost => Number.isFinite(cost) && cost >= 0)) return null;
  return costs.reduce((total, cost) => total + cost, 0) / costs.length;
}

function ProductViewSwitcher({ view, onChange }: {
  view: "table" | "grid";
  onChange: (view: "table" | "grid") => void;
}) {
  const options = [
    { value: "table", label: "Tabla", path: "M4 5h16v14H4zM4 10h16M4 14.5h16M9 10v9" },
    { value: "grid", label: "Cuadrícula", path: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" },
  ] as const;
  return <div role="group" aria-label="Vista"
    className="inline-flex shrink-0 gap-0.5 rounded-xl border border-pw-line bg-pw-canvas p-0.5">
    {options.map(option => <button key={option.value} type="button" aria-label={option.label} title={option.label}
      aria-pressed={view === option.value}
      className="grid size-11 place-items-center rounded-lg border border-transparent max-md:w-auto max-md:flex-1 text-pw-muted hover:text-pw-ink focus-visible:outline-2 focus-visible:outline-pw-brand aria-pressed:border-pw-line aria-pressed:bg-pw-surface aria-pressed:text-pw-brand-deep"
      onClick={() => onChange(option.value)}>
      <svg aria-hidden="true" className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={option.path} /></svg>
    </button>)}
  </div>;
}

function productSizeNames(product: ProductDTO, availableOnly = false) {
  const sizes = [...new Set(product.presentations.flatMap(current =>
    current.sizes.filter(size => !availableOnly || size.availableQuantity > 0).map(size => size.sizeName?.trim() || "Talla única")))];
  const isNumericSize = (size: string) => /^\d+(?:[.,]\d+)?$/.test(size);
  const numericSizes = sizes.filter(isNumericSize).sort((a, b) =>
    Number(a.replace(",", ".")) - Number(b.replace(",", ".")));
  let numericIndex = 0;
  return sizes.map(size => isNumericSize(size) ? numericSizes[numericIndex++] : size);
}

type ProductListingProps = ProductActions & {
  products: ProductDTO[];
  cache: Record<number, ProductImageDTO[]>;
  group: GroupMode;
};

const compactProductsQuery = "(max-width: 767px)";

function subscribeToCompactProducts(callback: () => void) {
  const media = window.matchMedia?.(compactProductsQuery);
  media?.addEventListener("change", callback);
  return () => media?.removeEventListener("change", callback);
}

function isCompactProductsViewport() {
  return window.matchMedia?.(compactProductsQuery).matches ?? false;
}

function ProductsTable({ products, cache, group, ...actions }: ProductListingProps) {
  const compact = useSyncExternalStore(subscribeToCompactProducts, isCompactProductsViewport, () => false);
  const { recommendationControl, onVariants, onCatalogPublication, onProductMovement, onManageImages, onManagePrice, onViewPhotos } = actions;
  const rows = group === "presentation"
    ? products.flatMap(product => product.presentations.map(presentation => ({ product, presentation })))
    : products.map(product => ({ product, presentation: undefined }));

  if (compact) {
    return <ul aria-label="Listado de productos" className="divide-y divide-pw-line overflow-hidden rounded-xl border border-pw-line bg-pw-surface text-pw-ink">
      {rows.map(({ product, presentation }) => {
        const item = presentation ? { ...product, presentations: [presentation] } : product;
        const available = productTotals(item).available;
        const cost = averageUnitCost(item.presentations.flatMap(entry => entry.sizes));
        const names = item.presentations.map(entry => entry.name?.trim()).filter(Boolean).join(" · ");
        const sizes = productSizeNames(item).join(" · ");
        const { cover, coverImage } = productCover(product, cache, presentation);
        const label = "Código " + product.code + (presentation?.name ? " · " + presentation.name : "");
        return <li key={presentation ? `${product.id}-${presentation.id}` : product.id}
          className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2.5 px-3 py-3">
          <button type="button" aria-label={"Ver fotos de " + label} aria-haspopup="dialog"
            className="h-16 w-13 shrink-0 cursor-zoom-in overflow-hidden rounded-lg focus-visible:outline-2 focus-visible:outline-pw-brand"
            onClick={() => onViewPhotos({ product, presentationId: presentation?.id, cover, coverImage })}>
            <ProductImage src={cover} alt="" className="h-full w-full" />
          </button>
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-1.5">
            <div className="min-w-0 leading-tight">
              <strong className="text-xl font-black tracking-tight tabular-nums text-pw-ink">{product.code}</strong>
              {(names || product.subcategoryName) && <p className="mt-1 wrap-break-word text-xs text-pw-muted">{names || product.subcategoryName}</p>}
            </div>
            <div className="text-right tabular-nums">
              <p className="whitespace-nowrap text-sm font-extrabold text-pw-ink">{price(item)}</p>
              <p className="mt-0.5 whitespace-nowrap text-xs text-pw-muted">Costo {cost === null ? "—" : formatProductPrice(cost)}</p>
            </div>
            <p className="col-span-2 wrap-break-word text-sm font-semibold">
              <span className="sr-only">Tallas: </span>{sizes || "Sin tallas"}
            </p>
          </div>
          {presentation && recommendationControl && <div className="col-span-2">{recommendationControl(product, presentation)}</div>}
          <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 border-t border-pw-line pt-2">
            <span className="rounded-md bg-pw-canvas px-2 py-1 text-xs font-semibold tabular-nums text-pw-muted">
              <strong className="text-sm font-extrabold text-pw-ink">{available}</strong> {available === 1 ? "disponible" : "disponibles"}
            </span>
            <div className="flex items-center gap-1.5">
              <button type="button" aria-label={"Ver variantes de " + label} aria-haspopup="dialog"
                className="min-h-11 whitespace-nowrap rounded-lg border border-pw-line px-3 text-xs font-bold hover:bg-pw-brand-soft focus-visible:outline-2 focus-visible:outline-pw-brand"
                onClick={() => onVariants(product, presentation)}>Ver variantes</button>
              <ProductActionsMenu product={product} onCatalogPublication={onCatalogPublication}
                onMovements={() => onProductMovement(product, presentation)} onManageImages={() => onManageImages(product, presentation)}
                onManagePrice={() => onManagePrice(product, presentation)} />
            </div>
          </div>
        </li>;
      })}
    </ul>;
  }

  return <div className="overflow-x-auto rounded-2xl border border-pw-line bg-pw-surface text-pw-ink [scrollbar-color:var(--color-pw-line)_var(--color-pw-canvas)] focus-visible:outline-2 focus-visible:outline-pw-brand"
    role="region" aria-label="Listado de productos" tabIndex={0}>
    <table aria-label="Productos agrupados por producto, con sus presentaciones y disponibilidad."
      className="w-full min-w-[900px] table-fixed border-collapse text-left text-sm">
      <colgroup>
        <col className="w-[21%]" /><col className="w-[14%]" /><col className="w-[14%]" />
        <col className="w-[11%]" /><col className="w-[12%]" /><col className="w-[11%]" />
        <col className="w-[17%]" />
      </colgroup>
      <thead className="border-b border-pw-line bg-pw-canvas text-xs text-pw-muted">
        <tr>{["Producto", "Presentaciones", "Tallas", "Costo", "Precio", "Disponible", "Acciones"].map((header, index) =>
          <th key={header} scope="col" className={"px-3 py-3 font-bold " +
            (index === 0 ? "pl-4" : index === 6 ? "pr-4 text-right" : index >= 2 && index <= 5 ? "text-center" : "")}>
            {header}
          </th>)}</tr>
      </thead>
      <tbody className="divide-y divide-pw-line">
        {rows.map(({ product, presentation }) => {
          const item = presentation ? { ...product, presentations: [presentation] } : product;
          const names = item.presentations.map(p => text(p.name, "-")).join(" · ");
          const available = productTotals(item).available;
          const cost = averageUnitCost(item.presentations.flatMap(p => p.sizes));
          const { cover, coverImage } = productCover(product, cache, presentation);
          return <tr key={presentation ? `${product.id}-${presentation.id}` : product.id}
            className="align-middle even:bg-pw-canvas/40 hover:bg-pw-canvas focus-within:bg-pw-canvas">
            <td className="py-2.5 pl-4 pr-3">
              <div className="flex min-w-0 items-center gap-3">
                <button type="button" aria-label={"Ver fotos del código " + product.code} aria-haspopup="dialog"
                  className="size-11 shrink-0 cursor-zoom-in rounded-lg focus-visible:outline-2 focus-visible:outline-pw-brand"
                  onClick={() => onViewPhotos({ product, presentationId: presentation?.id, cover, coverImage })}>
                  <ProductImage src={cover} alt={"Imagen de " + product.name} className="size-full" />
                </button>
                <div className="min-w-0 leading-snug">
                  <strong className="block text-base font-extrabold tabular-nums">{product.code}</strong>
                  <span className="mt-0.5 block truncate text-xs text-pw-muted" title={product.subcategoryName ?? undefined}>
                    {text(product.subcategoryName, "Sin subcategoría")}
                  </span>
                </div>
              </div>
            </td>
            <td className="px-3 py-2.5">
              {presentation && recommendationControl ? recommendationControl(product, presentation)
                : <span className="block wrap-break-word font-medium text-pw-muted">{names || "-"}</span>}
            </td>
            <td className="px-2 py-2.5 text-center tabular-nums text-pw-muted">{productSizeNames(item).join(" · ") || "—"}</td>
            <td className="whitespace-nowrap px-2 py-2.5 text-center tabular-nums text-pw-muted"
              title={cost === null ? undefined : "Costo promedio por unidad"}>{cost === null ? "—" : formatProductPrice(cost)}</td>
            <td className="whitespace-nowrap px-2 py-2.5 text-center font-extrabold tabular-nums">{price(item)}</td>
            <td className={"px-2 py-2.5 text-center font-extrabold tabular-nums " + (available > 0 ? "text-pw-ink" : "text-pw-muted")}>{available}</td>
            <td className="py-2.5 pl-1 pr-3">
              <div className="flex items-center justify-end gap-1.5">
                <button type="button" aria-label={"Ver variantes de " + (presentation ? text(presentation.name) + " · " : "") + product.name}
                  aria-haspopup="dialog" className="min-h-10 shrink-0 whitespace-nowrap rounded-lg border border-pw-line bg-pw-surface px-2 text-xs font-bold hover:bg-pw-brand-soft focus-visible:outline-2 focus-visible:outline-pw-brand"
                  onClick={() => onVariants(product, presentation)}>Ver variantes</button>
                <ProductActionsMenu product={product} onCatalogPublication={onCatalogPublication}
                  onMovements={() => onProductMovement(product, presentation)} onManageImages={() => onManageImages(product, presentation)}
                  onManagePrice={() => onManagePrice(product, presentation)} />
              </div>
            </td>
          </tr>;
        })}
      </tbody>
    </table>
  </div>;
}

function ProductActionsMenu({ product, onMovements, onManageImages, onManagePrice, onCatalogPublication }: { product: ProductDTO; onCatalogPublication?: (product: ProductDTO) => void; onMovements: (product: ProductDTO) => void; onManageImages: (product: ProductDTO) => void; onManagePrice: () => void }) {
  const [open, setOpen] = useState(false); const [position, setPosition] = useState({ top: 0, left: 0 }); const menuRef = useRef<HTMLDivElement>(null); const popupRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!open) return undefined; const closeOnOutsideClick = (event: MouseEvent) => { if (!menuRef.current?.contains(event.target as Node) && !popupRef.current?.contains(event.target as Node)) setOpen(false); }; const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); }; const closeOnScroll = () => setOpen(false); document.addEventListener("mousedown", closeOnOutsideClick); document.addEventListener("keydown", closeOnEscape); window.addEventListener("scroll", closeOnScroll, true); window.addEventListener("resize", closeOnScroll); return () => { document.removeEventListener("mousedown", closeOnOutsideClick); document.removeEventListener("keydown", closeOnEscape); window.removeEventListener("scroll", closeOnScroll, true); window.removeEventListener("resize", closeOnScroll); }; }, [open]);
  const publicationAction = typeof product.isPublishedInCatalog === "boolean" ? onCatalogPublication : undefined;
  const toggleMenu = (event: { currentTarget: HTMLButtonElement }) => { if (!open) { const rect = event.currentTarget.getBoundingClientRect(); const height = publicationAction ? 200 : 160; const above = rect.bottom + height > window.innerHeight && rect.top >= height; setPosition({ top: above ? rect.top - height + 8 : rect.bottom + 8, left: Math.max(8, Math.min(rect.right - 208, window.innerWidth - 216)) }); } setOpen((value) => !value); };
  const choose = (action: (product: ProductDTO) => void) => { setOpen(false); action(product); };
  return <div ref={menuRef} className="relative flex justify-center"><button type="button" aria-label={"Acciones de " + product.name} aria-expanded={open} aria-haspopup="menu" title="Abrir acciones" className="grid h-10 w-10 place-items-center rounded-lg border border-pw-line text-pw-ink transition-colors hover:border-pw-brand hover:bg-pw-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pw-brand/40" onClick={toggleMenu}><svg aria-hidden="true" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M12 5.5h.01M12 12h.01M12 18.5h.01" /></svg></button>{open ? createPortal(<div ref={popupRef} role="menu" aria-label={"Acciones de " + product.name} style={{ top: position.top, left: position.left }} className="fixed z-50 w-52 rounded-xl border border-pw-line bg-white p-1.5 shadow-xl"><button type="button" role="menuitem" className="flex min-h-10 w-full items-center rounded-lg px-3 text-left text-sm font-bold text-pw-ink hover:bg-pw-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pw-brand/40" onClick={() => choose(onMovements)}>Ver movimientos</button><button type="button" role="menuitem" className="flex min-h-10 w-full items-center rounded-lg px-3 text-left text-sm font-bold text-pw-ink hover:bg-pw-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pw-brand/40" onClick={() => choose(onManageImages)}>Gestionar imágenes</button><button type="button" role="menuitem" className="flex min-h-10 w-full items-center rounded-lg px-3 text-left text-sm font-bold text-pw-ink hover:bg-pw-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pw-brand/40" onClick={() => { setOpen(false); onManagePrice(); }}>Modificar precio</button>{publicationAction && <button type="button" role="menuitem" onClick={() => choose(publicationAction)}
    className="flex min-h-10 w-full items-center rounded-lg px-3 text-left text-sm font-bold text-pw-ink hover:bg-pw-brand-soft focus-visible:outline-2 focus-visible:outline-pw-brand">
    {product.isPublishedInCatalog ? "Retirar del catálogo" : "Publicar en catálogo"}
  </button>}</div>, document.body) : null}</div>;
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
  const variants = target.presentation?.sizes ?? target.product.presentations.flatMap(presentation => presentation.sizes);
  const variantCount = variants.length;
  const currentPrices = variants.map(variant => variant.discountedSalePrice ?? variant.salePrice);
  const minCurrentPrice = Math.min(...currentPrices);
  const maxCurrentPrice = Math.max(...currentPrices);
  const currentPriceLabel = variantCount === 0 ? "Sin precio" : minCurrentPrice === maxCurrentPrice
    ? formatProductPrice(minCurrentPrice)
    : formatProductPrice(minCurrentPrice) + " a " + formatProductPrice(maxCurrentPrice);
  const averageCost = averageUnitCost(variants);
  const newPrice = Number(value);
  const profit = averageCost !== null && Number.isFinite(newPrice) && newPrice > 0 ? newPrice - averageCost : null;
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
  return (
    <div className="fixed inset-0 z-[60] grid grid-cols-1 items-end justify-items-center bg-black/55 p-2 sm:place-items-center sm:p-5"
      role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="product-price-title"
        className="flex max-h-[calc(100dvh-1rem)] w-full min-w-0 max-w-lg flex-col overflow-hidden rounded-2xl border border-pw-line bg-pw-surface shadow-2xl sm:max-h-[calc(100dvh-2.5rem)]">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-pw-line px-4 py-2.5 sm:px-6 sm:py-4">
          <h2 id="product-price-title" className="text-xl font-extrabold text-pw-ink">Modificar precio</h2>
          <button ref={closeRef} type="button" aria-label="Cerrar modificación de precio" onClick={onClose}
            className="grid size-11 shrink-0 place-items-center rounded-xl border border-pw-line text-xl text-pw-ink hover:bg-pw-canvas focus-visible:outline-2 focus-visible:outline-pw-brand">×</button>
        </header>
        <form onSubmit={save} className="flex min-h-0 min-w-0 flex-col">
          <div className="min-h-0 min-w-0 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 sm:space-y-5 sm:px-6 sm:py-5">
            <div className="flex items-center gap-3 rounded-xl border border-pw-line bg-pw-canvas p-3">
              <ProductImage alt={"Imagen de " + target.product.name}
                src={target.presentation?.primaryImageUrl ?? target.product.primaryImageUrl}
                className="size-11 shrink-0 sm:size-14" />
              <div className="min-w-0 space-y-1">
                <p className="text-xs font-bold text-pw-muted">Código {target.product.code}</p>
                <p className="break-words text-sm font-extrabold text-pw-ink">{scopeLabel}</p>
                <p className="text-sm text-pw-muted">Se actualizarán {variantCount} {variantCount === 1 ? "variante" : "variantes"}.</p>
              </div>
            </div>
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
              <dl className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-1 rounded-lg border border-pw-line px-3 py-2.5 sm:block sm:border-0 sm:p-0">
                <dt className="text-sm font-extrabold text-pw-ink">Precio actual</dt>
                <dd className="min-w-0 text-right text-sm font-extrabold tabular-nums text-pw-muted sm:mt-2 sm:flex sm:min-h-16 sm:items-center sm:rounded-xl sm:border sm:border-pw-line sm:px-4 sm:text-left sm:text-base">
                  {currentPriceLabel}
                </dd>
              </dl>
              <div className="min-w-0">
                <label htmlFor="product-price" className="text-sm font-extrabold text-pw-ink">Nuevo precio</label>
                <div className="mt-1.5 flex min-h-12 min-w-0 items-center gap-2 rounded-xl border border-pw-line bg-pw-canvas px-3 sm:mt-2 sm:min-h-16 sm:gap-3 sm:px-4 focus-within:border-pw-brand focus-within:ring-2 focus-within:ring-pw-brand/25">
                  <span aria-hidden="true" className="border-r border-pw-line pr-3 text-sm font-extrabold text-pw-muted">C$</span>
                  <input id="product-price" type="number" inputMode="decimal" min="0.01" step="0.01" value={value}
                    disabled={saving} aria-invalid={error ? true : undefined} aria-describedby={error ? "product-price-error" : undefined}
                    onChange={(event) => { setValue(event.target.value); setError(null); }}
                    className="min-h-11 w-0 min-w-0 flex-1 bg-transparent text-xl sm:min-h-14 sm:text-2xl font-extrabold tabular-nums text-pw-ink outline-none" />
                </div>
                {value === "" && !error && <p className="mt-2 text-sm text-pw-muted">Las variantes tienen precios distintos. Define el nuevo precio para todas.</p>}
                {error && <p id="product-price-error" role="alert" className="mt-2 text-sm font-semibold text-pw-brand-deep">{error}</p>}
              </div>
            </div>
            <dl className="grid grid-cols-2 gap-3 rounded-xl border border-pw-line bg-pw-canvas p-3 sm:p-4">
              <div>
                <dt className="text-xs font-bold text-pw-muted">Costo promedio por unidad</dt>
                <dd className="mt-1 text-sm font-extrabold tabular-nums text-pw-ink">{averageCost === null ? "Sin datos" : formatProductPrice(averageCost)}</dd>
              </div>
              <div className="border-l border-pw-line pl-3">
                <dt className="text-xs font-bold text-pw-muted">Ganancia bruta por unidad</dt>
                <dd className={"mt-1 text-sm font-extrabold tabular-nums " + (profit !== null && profit < 0 ? "text-pw-brand-deep" : "text-pw-ink")}>{profit === null ? "—" : formatProductPrice(profit)}</dd>
              </div>
            </dl>
          </div>
          <footer className="grid shrink-0 grid-cols-2 gap-2 border-t border-pw-line bg-pw-surface px-4 py-3 sm:flex sm:justify-end sm:px-6 sm:py-4">
            <button type="button" className="min-h-11 flex-1 rounded-xl border border-pw-line px-4 text-sm font-extrabold text-pw-ink hover:bg-pw-canvas focus-visible:outline-2 focus-visible:outline-pw-brand sm:flex-none"
              onClick={onClose}>Cancelar</button>
            <button type="submit" className="min-h-11 flex-1 rounded-xl bg-pw-brand px-4 text-sm font-extrabold text-white focus-visible:outline-2 focus-visible:outline-pw-brand disabled:opacity-60 sm:flex-none"
              disabled={saving}>{saving ? "Guardando…" : "Guardar precio"}</button>
          </footer>
        </form>
      </div>
    </div>
  );
}

function VariantTable({ product, presentation, onMovement, label, actions, thumbnail }: {
  product: ProductDTO;
  presentation: Presentation;
  onMovement: (product: ProductDTO, presentation: Presentation, variant: Variant) => void;
  label?: string;
  actions?: ReactNode;
  thumbnail?: ReactNode;
}) {
  const presentationName = text(presentation.name, "Sin color");
  return <section className="overflow-hidden rounded-xl border border-pw-line bg-pw-surface text-pw-ink">
    <header className="flex flex-wrap items-center justify-between gap-2 px-3 py-3 sm:px-5">
      <div className="flex min-w-0 items-center gap-2.5">
        {thumbnail}
        <h3 className="text-base font-extrabold leading-snug">{presentationName}</h3>
      </div>
      {actions}
    </header>
    <table aria-label={"Variantes de " + (label ?? product.name)} className="w-full table-fixed text-left text-sm">
      <colgroup>
        <col className="w-[13%] sm:w-[16%]" />
        <col className="w-[35%] sm:w-[26%]" />
        <col className="w-[16%] sm:w-[17%]" />
        <col className="w-[16%] sm:w-[17%]" />
        <col className="w-[20%] sm:w-[24%]" />
      </colgroup>
      <thead className="border-y border-pw-line bg-pw-canvas text-xs text-pw-muted">
        <tr>
          <th scope="col" className="py-2 pl-3 font-semibold sm:pl-5">Talla</th>
          <th scope="col" className="px-1 py-2 text-center font-semibold">Precio</th>
          <th scope="col" aria-label="Disponible" className="px-1 py-2 text-center font-bold text-pw-ink">
            <span className="sm:hidden">Disp.</span><span className="hidden sm:inline">Disponible</span>
          </th>
          <th scope="col" aria-label="Reservado" className="px-1 py-2 text-center font-semibold">
            <span className="sm:hidden">Res.</span><span className="hidden sm:inline">Reservado</span>
          </th>
          <th scope="col" aria-label="Historial" className="py-2 pr-3 text-right font-semibold sm:pr-5"><span className="sm:hidden">Hist.</span><span className="hidden sm:inline">Historial</span></th>
        </tr>
      </thead>
      <tbody className="divide-y divide-pw-line">
        {presentation.sizes.map(variant => {
          const size = text(variant.sizeName, "Sin definir");
          return <tr key={variant.id} className="align-middle hover:bg-pw-canvas">
            <th scope="row" className="break-words py-2 pl-3 font-extrabold sm:pl-5">{size}</th>
            <td className="px-1 py-2 text-center tabular-nums">
              <span className="block whitespace-nowrap text-xs font-bold sm:text-sm">{formatProductPrice(variant.discountedSalePrice ?? variant.salePrice)}</span>
              <span className="block text-[0.6875rem] text-pw-muted sm:text-xs">Costo <span className="whitespace-nowrap">{formatProductPrice(variant.unitCostNio)}</span></span>
            </td>
            <td className={`px-1 py-2 text-center font-extrabold tabular-nums ${variant.availableQuantity === 0 ? "text-pw-muted" : "text-pw-ink"}`}>{variant.availableQuantity}</td>
            <td className="px-1 py-2 text-center tabular-nums text-pw-muted">{variant.reservedQuantity}</td>
            <td className="py-1 pr-3 text-right sm:pr-5">
              <button type="button" aria-label={"Ver movimientos de " + text(presentation.name) + " · " + size}
                className="min-h-11 min-w-11 whitespace-nowrap rounded-lg text-xs font-bold text-pw-brand-deep underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-pw-brand sm:px-2"
                onClick={() => onMovement(product, presentation, variant)}>
                <span className="sm:hidden">Ver</span><span className="hidden sm:inline">Ver movimientos</span>
              </button>
            </td>
          </tr>;
        })}
        {presentation.sizes.length === 0 && <tr>
          <td colSpan={5} className="px-4 py-4 text-sm text-pw-muted">No hay tallas para esta presentación con los filtros actuales.</td>
        </tr>}
      </tbody>
    </table>
  </section>;
}

type GridProps = ProductActions & { cache: Record<number, ProductImageDTO[]> };

function ProductGrid({ products, group, ...cardProps }: GridProps & { products: ProductDTO[]; group: GroupMode }) {
  const items = group === "product" ? products.map(product => ({ product, presentation: undefined }))
    : products.flatMap(product => product.presentations.map(presentation => ({ product, presentation })));
  return <section aria-label="Catálogo en cuadrícula" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
    {items.map(({ product, presentation }) => <GridCard key={presentation ? product.id + "-" + presentation.id : product.id}
      product={product} presentation={presentation} {...cardProps} />)}
  </section>;
}

function GridCard({ product, presentation, cache, recommendationControl, onVariants, onViewPhotos, onCatalogPublication, onProductMovement, onManageImages, onManagePrice }:
  GridProps & { product: ProductDTO; presentation?: Presentation }) {
  const presentationName = presentation?.name?.trim();
  const label = ["Código " + product.code, presentationName].filter(Boolean).join(" · ");
  const item = presentation ? { ...product, presentations: [presentation] } : product;
  const lowest = lowestPrice(item);
  const displayPrice = lowest ? formatProductPrice(lowest.current) : "Sin precio";
  const regularPrice = lowest && lowest.regular > lowest.current ? formatProductPrice(lowest.regular) : null;
  const { cover, coverImage } = productCover(product, cache, presentation);
  const orderedSizes = productSizeNames(item, true);
  const state = productAvailability(item);

  return <article aria-label={label} className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-pw-line bg-white shadow-sm">
    <button type="button" aria-label={"Ver fotos de " + label}
      className="relative block aspect-[4/5] w-full cursor-zoom-in bg-pw-brand-soft focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pw-brand"
      onClick={() => onViewPhotos({ product, presentationId: presentation?.id, cover, coverImage })}>
      <ProductImage src={cover} alt="" className="h-full w-full rounded-none" fit="contain" />
      <span className="absolute left-2 top-2"><StatusBadge tone={productAvailabilityTone(state)}>{productAvailabilityLabel(state)}</StatusBadge></span>
    </button>
    <div className="flex flex-1 flex-col gap-2 p-2.5 sm:p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h3 className="text-sm font-extrabold text-pw-ink">{product.code}</h3>
        <span className="text-sm font-extrabold text-pw-brand-deep">{displayPrice}</span>
      </div>
      {regularPrice && <p className="text-xs text-pw-muted"><span className="sr-only">Precio normal </span><s>{regularPrice}</s></p>}
      <p className="-ml-1 rounded-md bg-pw-canvas py-1.5 pl-1 pr-2 text-left text-sm leading-snug text-pw-ink">
        {orderedSizes.length ? <>
          <span className="sr-only">Tallas disponibles: </span>
          <strong className="font-extrabold">{orderedSizes.join(" · ")}</strong>
        </> : <span className="font-semibold text-pw-muted">Sin tallas disponibles</span>}
      </p>
      {presentation && recommendationControl?.(product, presentation)}
      <div className="mt-auto flex items-center gap-1.5 border-t border-pw-line pt-2">
        <button type="button" aria-label={"Ver variantes de " + label}
          className="min-h-10 min-w-0 flex-1 rounded-lg border border-pw-line px-1 text-xs font-extrabold text-pw-ink hover:bg-pw-canvas focus-visible:outline-2 focus-visible:outline-pw-brand"
          onClick={() => onVariants(product, presentation)}>Ver variantes</button>
        <ProductActionsMenu product={product} onCatalogPublication={onCatalogPublication} onMovements={() => onProductMovement(product, presentation)} onManageImages={() => onManageImages(product, presentation)}
          onManagePrice={() => onManagePrice(product, presentation)} />
      </div>
    </div>
  </article>;
}

function VariantsDialog({ item, request, cache, onViewPhotos, onColorSaved, onClose, onMovement }: {
  request: RequestFn;
  cache: Record<number, ProductImageDTO[]>;
  onViewPhotos: (target: ProductPhotoTarget) => void;
  onColorSaved: (productId: number, presentationId: number, colorId: number | null) => void;
  item: { product: ProductDTO; presentation?: Presentation };
  onClose: () => void;
  onMovement: (product: ProductDTO, presentation: Presentation, variant: Variant) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const presentations = item.presentation ? [item.presentation] : item.product.presentations;
  const title = "Variantes de " + (item.presentation ? text(item.presentation.name) : item.product.name);
  useLayoutEffect(() => {
    const modal = dialogRef.current;
    if (!modal) return;
    const opener = document.activeElement;
    modal.showModal();
    closeRef.current?.focus();
    return () => {
      modal.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  return <dialog ref={dialogRef} aria-labelledby="product-variants-title"
    className="m-auto max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-2xl flex-col overflow-hidden rounded-2xl border border-pw-line bg-pw-surface text-pw-ink shadow-2xl backdrop:bg-black/45 open:flex sm:w-[calc(100%-2.5rem)]"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => {
      if (event.target !== event.currentTarget) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right ||
          event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
    }}>
    <header className="flex shrink-0 items-start justify-between gap-3 border-b border-pw-line px-4 py-4 sm:px-6">
      <div className="min-w-0">
        <h2 id="product-variants-title" className="text-base font-extrabold leading-snug sm:text-lg">{title}</h2>
        <p className="mt-1 break-words text-xs text-pw-muted">
          Tienda {item.product.code} · Proveedor {text(item.product.supplierProductCode, "Sin código")}
        </p>
      </div>
      <button ref={closeRef} type="button" aria-label="Cerrar variantes"
        className="grid size-11 shrink-0 place-items-center rounded-xl border border-pw-line text-xl hover:bg-pw-canvas focus-visible:outline-2 focus-visible:outline-pw-brand"
        onClick={onClose}>×</button>
    </header>
    <div className="min-h-0 space-y-4 overflow-y-auto bg-pw-canvas p-3 sm:p-5">
      {presentations.map(presentation => {
        const photos = productCover(item.product, cache, presentation);
        const name = text(presentation.name, "Sin color");
        return <VariantTable key={presentation.id} product={item.product}
          presentation={presentation} label={name} onMovement={onMovement}
          thumbnail={photos.cover && <button type="button" aria-label={"Ampliar imagen de " + name} aria-haspopup="dialog"
            className="size-11 shrink-0 cursor-zoom-in overflow-hidden rounded-lg focus-visible:outline-2 focus-visible:outline-pw-brand"
            onClick={() => onViewPhotos({ product: item.product, presentationId: presentation.id, ...photos })}>
            <ProductImage src={photos.cover} alt={"Imagen de " + name} className="size-full" />
          </button>}
          actions={<PresentationColorEditor request={request} productId={item.product.id} presentationId={presentation.id}
            colorId={presentation.colorId} onSaved={colorId => onColorSaved(item.product.id, presentation.id, colorId)} />} />;
      })}
    </div>
  </dialog>;
}
const movementTypes: Record<string, string> = {
  PurchaseReceived: "Recepción de compra", PurchaseShortage: "Faltante de compra", PurchaseSurplus: "Sobrante de compra",
  Sale: "Venta", SaleCancelled: "Venta cancelada", CustomerReturn: "Devolución de cliente", Return: "Devolución",
  IssueOpened: "Incidencia abierta", IssueReturnedToAvailable: "Incidencia devuelta a disponible",
  IssueRemovedFromInventory: "Retiro por incidencia", ReservationCreated: "Reserva creada", ReservationReleased: "Reserva liberada",
  ReservationConvertedToSale: "Reserva convertida en venta", SelectionSent: "Selección enviada",
  SelectionConvertedToSale: "Selección convertida en venta", SelectionReturned: "Selección devuelta",
  ExchangeReplacementReserved: "Prenda reservada para cambio", ExchangeReplacementDelivered: "Prenda entregada en cambio",
  ExchangeReplacementReservationReleased: "Reserva de cambio liberada",
  ExchangeReturnReceivedByAgency: "Devolución de cambio recibida por agencia",
  ExchangeReturnMissing: "Prenda faltante en cambio", SelectionResolutionReversed: "Resolución de selección revertida",
  Adjustment: "Ajuste", AdjustmentTransfer: "Ajuste de inventario",
};
const buckets: Record<string, string> = { External: "Externo", Available: "Disponible", Reserved: "Reservado", Unavailable: "No disponible", Damaged: "Dañado", OutOfInventory: "Fuera de inventario" };
function translate(value: string | null | undefined, values: Record<string, string>) { return value ? values[value] ?? value : "—"; }
const movementDateLabel = new Intl.DateTimeFormat("es-NI", {
  day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC",
});

const availableStockBucketId = 2;

function availableChange(entry: ProductInventoryMovementDTO) {
  return (Number(entry.toStockBucketId === availableStockBucketId) -
    Number(entry.fromStockBucketId === availableStockBucketId)) * entry.quantity;
}

function movementOrigins(entry: ProductInventoryMovementDTO, canViewOrders: boolean) {
  const origins: { id: number; label: string; href?: string }[] = [];
  if (entry.saleId) {
    const salePath = "/sales/" + entry.saleId;
    if (entry.saleExchangeId) {
      origins.push({ id: entry.saleExchangeId, label: "Cambio #" + entry.saleExchangeId, href: salePath + "#post-sale-exchange-" + entry.saleExchangeId });
    } else if (entry.saleReturnId) {
      origins.push({ id: entry.saleReturnId, label: "Devolución #" + entry.saleReturnId, href: salePath + "#post-sale-return-" + entry.saleReturnId });
    } else {
      origins.push({ id: entry.saleId, label: "Venta #" + entry.saleId, href: salePath });
    }
  }
  if (entry.orderId) origins.push({ id: entry.orderId, label: "Compra #" + entry.orderId, href: canViewOrders ? "/purchases/orders/" + entry.orderId : undefined });
  if (entry.productInventoryIssueId) {
    origins.push({ id: entry.productInventoryIssueId, label: "Incidencia #" + entry.productInventoryIssueId, href: "/inventory/issues/" + entry.productInventoryIssueId });
  }
  if (entry.inventoryAdjustmentId) origins.push({ id: entry.inventoryAdjustmentId, label: "Ajuste #" + entry.inventoryAdjustmentId });
  return origins;
}

function MovementsDialog({ request, product, presentation, variant, canViewOrders, onClose }: {
  request: RequestFn; product: ProductDTO; presentation?: Presentation; variant?: Variant; canViewOrders: boolean; onClose: () => void;
}) {
  const [history, setHistory] = useState<ProductInventoryHistoryDTO | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selection, setSelection] = useState(presentation ? String(presentation.id) : "");
  const [sizeSelection, setSizeSelection] = useState(variant ? String(variant.sizeId) : "");
  const closeRef = useRef<HTMLButtonElement>(null);
  const historyPath = "/api/v1/products/" + product.id + "/inventory-movements?includeVariants=true";
  useEffect(() => {
    const controller = new AbortController();
    void request(historyPath, { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error(await detail(response, "No se pudieron cargar los movimientos."));
      const result: ProductInventoryHistoryDTO = await response.json();
      if (!controller.signal.aborted) setHistory(result);
    }).catch((caught) => {
      if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : "No se pudieron cargar los movimientos.");
    });
    return () => controller.abort();
  }, [historyPath, request]);
  useEffect(() => { closeRef.current?.focus(); }, []);

  const items = history?.movements ?? [];
  const productPresentations = history?.presentations ?? product.presentations;
  const presentations = new Map(productPresentations.flatMap(item =>
    item.sizes.map(size => [size.id, item] as const)));
  const sizeOptions = new Map(productPresentations.flatMap(item =>
    item.sizes.map(size => [size.sizeId, text(size.sizeName, "Sin talla")] as const)));
  for (const entry of items) {
    if (!sizeOptions.has(entry.sizeId)) sizeOptions.set(entry.sizeId, text(entry.sizeName, "Sin talla"));
  }
  const visible = items.filter(entry =>
    (!selection || String(presentations.get(entry.productVariantId)?.id) === selection) &&
    (!sizeSelection || String(entry.sizeId) === sizeSelection));

  return <div className="fixed inset-0 z-[60] grid place-items-center bg-black/55 p-3 sm:p-5" role="presentation"
    onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div role="dialog" aria-modal="true" aria-labelledby="movement-dialog-title"
      className="flex max-h-[90dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-pw-line bg-white shadow-2xl"
      onKeyDown={event => { if (event.key === "Escape") onClose(); }}>
      <header className="shrink-0 border-b border-pw-line px-4 py-4 sm:px-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="movement-dialog-title" className="text-lg font-extrabold text-pw-ink">Movimientos de inventario</h2>
            <p className="mt-1 text-sm text-pw-muted">Código {product.code} · {product.name}</p>
          </div>
          <button ref={closeRef} type="button" aria-label="Cerrar movimientos"
            className="grid size-11 shrink-0 place-items-center rounded-xl border border-pw-line text-xl text-pw-ink hover:bg-pw-canvas focus-visible:outline-2 focus-visible:outline-pw-brand"
            onClick={onClose}>×</button>
        </div>
        <div className="mt-4 grid max-w-xl grid-cols-2 gap-3">
          <label className="grid gap-1.5 text-sm font-bold text-pw-ink" htmlFor="movement-presentation">
            Presentación
            <select id="movement-presentation" value={selection} onChange={event => setSelection(event.target.value)}
              className="min-h-11 rounded-lg border border-pw-line bg-pw-canvas px-3 focus-visible:outline-2 focus-visible:outline-pw-brand">
              <option value="">Todas</option>
              {productPresentations.map(item => <option key={item.id} value={item.id}>{text(item.name, "Sin color")}</option>)}
            </select>
          </label>
          <label className="grid gap-1.5 text-sm font-bold text-pw-ink" htmlFor="movement-size">
            Talla
            <select id="movement-size" value={sizeSelection} onChange={event => setSizeSelection(event.target.value)}
              className="min-h-11 rounded-lg border border-pw-line bg-pw-canvas px-3 focus-visible:outline-2 focus-visible:outline-pw-brand">
              <option value="">Todas</option>
              {[...sizeOptions].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        </div>
      </header>
      <div className="min-h-0 overflow-auto bg-pw-canvas">
        {error ? <p role="alert" className="p-4 text-sm font-semibold text-pw-brand-deep">{error}</p>
          : history === null ? <p role="status" className="p-4 text-sm text-pw-muted">Cargando movimientos…</p>
          : visible.length === 0 ? <p className="p-4 text-sm text-pw-muted">No hay movimientos para esta selección.</p>
          : <table className="w-full min-w-[42rem] table-fixed border-collapse text-left text-sm">
            <colgroup>
              <col className="w-[13%]" />
              <col className="w-[32%]" />
              <col className="w-[16%]" />
              <col className="w-[18%]" />
              <col className="w-[9%]" />
              <col className="w-[12%]" />
            </colgroup>
            <thead className="sticky top-0 z-10 bg-white text-xs text-pw-muted">
              <tr>{["Fecha", "Movimiento", "Variante", "Comentario", "Cambio en disponible", "Disponible después"].map((label, index) =>
                <th key={label} scope="col" className={"border-b border-pw-line px-3 py-3 font-extrabold " + (index >= 4 ? "text-right" : "")}
                  title={index === 5 ? "Unidades disponibles de esta presentación y talla después del movimiento" : index === 4 ? "Cambio en unidades disponibles" : undefined}>{label}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-pw-line">
              {visible.map((entry, index) => {
                const date = entry.movementDate.slice(0, 10);
                const origins = movementOrigins(entry, canViewOrders);
                const primaryOrigin = origins.find(origin => origin.href);
                const secondaryOrigins = origins.filter(origin => origin !== primaryOrigin);
                const movementTitle = translate(entry.inventoryMovementTypeName, movementTypes);
                const comment = entry.comments?.trim();
                const startsNewDay = index > 0 && visible[index - 1].movementDate.slice(0, 10) !== date;
                const change = availableChange(entry);
                const changeLabel = change > 0 ? "+" + change : change < 0 ? "−" + Math.abs(change) : "Sin cambio";
                return <tr key={entry.id}
                  className={"align-middle even:bg-white/40" + (startsNewDay ? " border-t-2 border-t-pw-line" : "")}>
                  <td className="whitespace-nowrap px-3 py-2.5 text-xs tabular-nums text-pw-muted"><time dateTime={date}>{movementDateLabel.format(new Date(date))}</time></td>
                  <td className="break-words px-3 py-2.5">
                    {primaryOrigin?.href ? <Link to={primaryOrigin.href} title={primaryOrigin.label} aria-label={movementTitle + " · " + primaryOrigin.label}
                      className="font-bold text-pw-brand-deep underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-pw-brand">
                      {movementTitle} <span className="whitespace-nowrap">#{primaryOrigin.id}</span>
                    </Link> : <div className="font-bold text-pw-ink">{movementTitle}</div>}
                    <div className="mt-0.5 text-xs text-pw-muted">{translate(entry.fromStockBucketName, buckets)} → {translate(entry.toStockBucketName, buckets)}</div>
                    {secondaryOrigins.length > 0 && <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-xs">
                      {secondaryOrigins.map(origin => origin.href
                        ? <Link key={origin.label} to={origin.href}
                          className="font-bold text-pw-brand-deep underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-pw-brand">{origin.label}</Link>
                        : <span key={origin.label} className="text-pw-muted">{origin.label}</span>)}
                    </div>}
                  </td>
                  <td className="break-words px-3 py-2.5 text-pw-ink">
                    {text(presentations.get(entry.productVariantId)?.name ?? entry.variant, "—")}
                    {entry.sizeName && <span className="mt-0.5 block text-xs text-pw-muted">{entry.sizeName}</span>}
                  </td>
                  <td className="break-words px-3 py-2.5 text-xs text-pw-muted">
                    {comment && comment.length > 80 ? <details>
                      <summary className="w-fit cursor-pointer font-semibold hover:text-pw-ink focus-visible:outline-2 focus-visible:outline-pw-brand">Ver comentario</summary>
                      <p className="mt-1 whitespace-pre-wrap break-words">{comment}</p>
                    </details> : <span className="whitespace-pre-wrap">{comment || "—"}</span>}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {entry.fromStockBucketId !== undefined && entry.toStockBucketId !== undefined ? <div
                      aria-label={"Cambio en disponible · " + changeLabel}
                      className={change === 0 ? "text-xs font-semibold text-pw-muted" : "text-base font-extrabold text-pw-ink"}>
                      {changeLabel}
                    </div> : "—"}
                  </td>
                  <td className="border-l border-pw-line px-3 py-2.5 text-right font-extrabold tabular-nums text-pw-ink">{entry.availableQuantityAfter ?? "—"}</td>
                </tr>;
              })}
            </tbody>
          </table>}
      </div>
    </div>
  </div>;
}
async function exportProducts(request: RequestFn, filters: ProductFilters, setBusy: (value: boolean) => void, showToast: ReturnType<typeof useToast>["showToast"]) { setBusy(true); try { const response = await request("/api/v1/products/export?" + query(filters)); if (!response.ok) { showToast({ tone: "error", title: "No pudimos exportar los productos", detail: await detail(response, "Intenta nuevamente en unos segundos.") }); return; } const url = URL.createObjectURL(await response.blob()); const link = document.createElement("a"); link.href = url; link.download = "productos.xlsx"; document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url); } catch { showToast({ tone: "error", title: "No pudimos exportar los productos", detail: "Intenta nuevamente en unos segundos." }); } finally { setBusy(false); } }
