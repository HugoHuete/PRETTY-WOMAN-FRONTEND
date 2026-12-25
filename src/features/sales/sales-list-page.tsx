import { DateFilter } from "../../shared/ui/date-filter";
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigationType, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/auth-provider";
import { usePageActions } from "../../shared/layout/page-actions-context";
import { FilterBar } from "../../shared/ui/filter-bar";
import { Pagination } from "../../shared/ui/pagination";
import { EmptyState, ErrorState, LoadingState } from "../../shared/ui/screen-state";
import { SelectControl } from "../../shared/ui/select-control";
import { StatusBadge } from "../../shared/ui/status-badge";
import { ShipmentClientDialog } from "../shipments/shipment-client-dialog";
import { ApiRequestError, getSales } from "./sales-api";
import { advancedSalesFilterKeys, buildSalesSearchParams, readSalesFilters } from "./sales-filter-state";
import { paymentStatuses, saleChannels, saleStatuses, type SaleRecord, type SalesFilters } from "./sales-types";

type AdvancedFilters = Pick<SalesFilters, (typeof advancedSalesFilterKeys)[number]>;
const advancedFilterDelay = 650;
function normalizeAdvancedValue(key: keyof AdvancedFilters, value: string) {
  return key === "productCode" && value ? String(Number(value)) : value.trim();
}

const currency = new Intl.NumberFormat("es-NI", { style: "currency", currency: "NIO" });
const saleTone = (id: number) => ({ 1: "warning", 2: "info", 3: "info", 4: "info", 5: "success", 6: "danger" }[id] ?? "neutral") as "success" | "warning" | "danger" | "info" | "neutral";
const paymentTone = (id: number) => ({ 1: "danger", 2: "warning", 3: "success", 4: "neutral" }[id] ?? "neutral") as "success" | "warning" | "danger" | "info" | "neutral";
function catalogName(id: number, fallback: string | null, options: readonly { id: number; name: string }[]) { return options.find((option) => option.id === id)?.name ?? fallback ?? "—"; }
const dateTime = new Intl.DateTimeFormat("es-NI", {
  day: "2-digit", month: "2-digit", year: "numeric", hour: "numeric", minute: "2-digit",
});
const saleCount = new Intl.NumberFormat("es-NI");
const saleColumns = ["Venta", "Clienta y canal", "Estado", "Pago", "Total"] as const;

function SalesTable({ sales, onClient }: { sales: SaleRecord[]; onClient: (id: number) => void }) {
  return (
    <div className="overflow-hidden rounded-xl border border-pw-line bg-pw-surface">
      <table role="table" aria-label="Ventas registradas" className="block w-full text-left text-sm md:table">
        <thead role="rowgroup" className="sr-only text-xs font-semibold text-pw-muted md:not-sr-only md:table-header-group md:bg-pw-canvas">
          <tr role="row">
            {saleColumns.map((heading) => (
              <th key={heading} role="columnheader" scope="col" className={`border-b border-pw-line px-4 py-3 ${heading === "Total" ? "text-right" : ""}`}>
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup" className="block divide-y divide-pw-line md:table-row-group">
          {sales.map((sale) => {
            const { clientId } = sale;
            const date = new Date(sale.saleDate);
            const validDate = !Number.isNaN(date.getTime());
            return (
              <tr key={sale.id} role="row" className="grid min-w-0 grid-cols-2 items-start gap-x-3 gap-y-3 px-4 py-3.5 md:table-row md:p-0 md:even:bg-pw-canvas/50 md:hover:bg-pw-canvas md:focus-within:bg-pw-canvas">
                <th role="rowheader" scope="row" className="min-w-0 text-left font-normal align-middle md:px-4 md:py-2">
                  <Link aria-label={`Ver venta #${sale.id}`} to={`/sales/${sale.id}`} className="inline-flex min-h-8 items-center rounded-sm font-extrabold tabular-nums text-pw-brand-deep hover:underline focus-visible:outline-2 focus-visible:outline-pw-brand-deep">
                    #{sale.id}
                  </Link>
                  <time dateTime={validDate ? date.toISOString() : undefined} className="block text-xs text-pw-muted tabular-nums">
                    {validDate ? dateTime.format(date) : sale.saleDate}
                  </time>
                </th>
                <td role="cell" className="col-span-2 min-w-0 break-words align-middle md:px-4 md:py-2">
                  {clientId !== null ? (
                    <button type="button" aria-haspopup="dialog" onClick={() => onClient(clientId)} className="min-h-9 rounded-sm text-left font-semibold text-pw-ink underline decoration-pw-brand/50 underline-offset-4 hover:text-pw-brand-deep focus-visible:outline-2 focus-visible:outline-pw-brand-deep">
                      {sale.clientName || "Ver clienta"}
                    </button>
                  ) : <div className={sale.clientName ? "font-semibold" : "text-xs text-pw-muted"}>{sale.clientName || "Sin clienta"}</div>}
                  <div className="text-xs text-pw-muted">{catalogName(sale.saleChannelId, sale.saleChannelName, saleChannels)}</div>
                </td>
                <td role="cell" className="min-w-0 align-middle md:px-4 md:py-2">
                  <div className="mb-1 text-xs text-pw-muted md:hidden" aria-hidden="true">Estado</div>
                  <div className="flex flex-wrap items-start gap-1">
                    <StatusBadge tone={saleTone(sale.saleStatusId)}>{catalogName(sale.saleStatusId, sale.saleStatusName, saleStatuses)}</StatusBadge>
                    {sale.hasPendingSelection && <StatusBadge tone="warning">Selección pendiente</StatusBadge>}
                  </div>
                </td>
                <td role="cell" className="min-w-0 align-middle md:px-4 md:py-2">
                  <div className="mb-1 text-xs text-pw-muted md:hidden" aria-hidden="true">Pago</div>
                  <StatusBadge tone={paymentTone(sale.salePaymentStatusId)}>{catalogName(sale.salePaymentStatusId, sale.salePaymentStatusName, paymentStatuses)}</StatusBadge>
                </td>
                <td role="cell" className="col-start-2 row-start-1 min-w-0 break-words pt-1 text-right text-base font-extrabold tabular-nums align-middle md:px-4 md:py-2">
                  {currency.format(sale.total)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function SalesListPage() {
  const { request, session } = useAuth();
  const isAdmin = session?.user.roles.includes("Admin") ?? false;
  const [clientId, setClientId] = useState<number | null>(null);
  const { setAction, setHeading } = usePageActions();
  const [params, setParams] = useSearchParams();
  const { key: locationKey } = useLocation();
  const navigationType = useNavigationType();
  const [dateResetKey, setDateResetKey] = useState(0);
  const filters = useMemo(() => readSalesFilters(params), [params]);
  const activeAdvancedFilters = advancedSalesFilterKeys.filter((key) => filters[key]).length + Number(filters.hasPendingSelection);
  const [showAdvanced, setShowAdvanced] = useState(activeAdvancedFilters > 0);
  const [advancedDraft, setAdvancedDraft] = useState<{ values: AdvancedFilters; pending: boolean } | null>(null);
  const [result, setResult] = useState<Awaited<ReturnType<typeof getSales>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; forbidden: boolean } | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => { setHeading({ title: "Ventas", breadcrumbs: null }); return () => setHeading(null); }, [setHeading]);
  useEffect(() => {
    setAction(
      <div className="pw-sales-header-actions flex min-w-0 flex-wrap items-center gap-2">
        <Link to="/sales/post-sale" className="inline-flex min-h-11 items-center rounded-lg border border-pw-line bg-pw-surface px-3 text-xs font-extrabold text-pw-ink hover:bg-pw-brand-soft sm:px-4 sm:text-sm focus-visible:outline-3 focus-visible:outline-pw-brand-deep focus-visible:outline-offset-2">
          Cambios y devoluciones
        </Link>
        <Link to="/sales/new" className="inline-flex min-h-11 items-center rounded-lg bg-pw-brand px-3 text-xs font-extrabold text-white hover:bg-pw-brand-deep sm:px-4 sm:text-sm focus-visible:outline-3 focus-visible:outline-pw-brand-deep focus-visible:outline-offset-2">
          Nueva venta
        </Link>
      </div>,
    );
    return () => setAction(null);
  }, [setAction]);
  useEffect(() => {
    let active = true;
    setLoading(true); setError(null);
    void getSales(request, filters).then((page) => { if (active) setResult(page); }).catch((caught: unknown) => {
      if (!active) return;
      setError({ message: caught instanceof Error ? caught.message : "No se pudieron cargar las ventas.", forbidden: caught instanceof ApiRequestError && caught.status === 403 });
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [filters, request, retry]);

  const update = (patch: Partial<typeof filters>) => setParams(buildSalesSearchParams({ ...filters, ...patch, page: patch.page ?? 1 }));
  const dateInput = (label: string, key: "startDate" | "endDate", value: string) => <label htmlFor={key} className="grid min-w-0 gap-1.5 text-xs font-extrabold text-pw-muted">{label}<DateFilter resetKey={dateResetKey} id={key} value={value} onChange={(next) => { if (key === "endDate" && next && filters.startDate && next < filters.startDate) { setDateResetKey((current) => current + 1); update({ endDate: filters.startDate }); } else update(key === "startDate" ? { startDate: next } : { endDate: next }); }} /></label>;
  const select = (id: string, label: string, value: string, values: readonly { id: number; name: string }[], key: "saleStatusId" | "salePaymentStatusId" | "saleChannelId") => <label htmlFor={id} className="grid min-w-0 gap-1.5 text-xs font-extrabold text-pw-muted">{label}<SelectControl id={id} aria-label={label} value={value} options={[{ value: "", label: "Todos" }, ...values.map((option) => ({ value: String(option.id), label: option.name }))]} onChange={(event) => update({ [key]: event.target.value })} /></label>;
  useEffect(() => {
    if (navigationType === "POP") setAdvancedDraft(null);
  }, [locationKey, navigationType]);

  useEffect(() => {
    if (!advancedDraft?.pending) return;
    const timer = window.setTimeout(() => {
      const next = { ...filters };
      for (const key of advancedSalesFilterKeys) next[key] = normalizeAdvancedValue(key, advancedDraft.values[key]);
      setAdvancedDraft({ ...advancedDraft, pending: false });
      if (advancedSalesFilterKeys.some((key) => next[key] !== filters[key])) {
        setParams(buildSalesSearchParams({ ...next, page: 1 }), { replace: true });
      }
    }, advancedFilterDelay);
    return () => window.clearTimeout(timer);
  }, [advancedDraft, filters, setParams]);

  const advancedValues = advancedDraft && (advancedDraft.pending ||
    advancedSalesFilterKeys.every((key) => normalizeAdvancedValue(key, advancedDraft.values[key]) === filters[key]))
    ? advancedDraft.values
    : filters;

  const updateAdvanced = (key: keyof AdvancedFilters, value: string) => {
    if (key === "productCode" && (!/^\d{0,10}$/.test(value) || Number(value) > 2147483647)) return;
    setAdvancedDraft({ values: { ...advancedValues, [key]: value }, pending: true });
  };
  const advancedLabel = showAdvanced ? "Menos filtros" : "Más filtros";
  return <div className="space-y-4">
    <FilterBar
      className="min-[375px]:grid! min-[375px]:grid-cols-2 items-end xl:grid-cols-[repeat(5,minmax(0,1fr))_auto]"
      aria-label="Filtros de ventas"
      onSubmit={(event) => event.preventDefault()}
    >
      {dateInput("Desde", "startDate", filters.startDate)}{dateInput("Hasta", "endDate", filters.endDate)}
      {select("sale-status", "Estado de venta", filters.saleStatusId, saleStatuses, "saleStatusId")}
      {select("payment-status", "Estado de pago", filters.salePaymentStatusId, paymentStatuses, "salePaymentStatusId")}
      {select("sale-channel", "Canal", filters.saleChannelId, saleChannels, "saleChannelId")}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" aria-label={activeAdvancedFilters ? `${advancedLabel} (${activeAdvancedFilters})` : advancedLabel} title={advancedLabel} aria-expanded={showAdvanced} aria-controls="sales-advanced-filters" onClick={() => setShowAdvanced((value) => !value)} className="relative grid size-11 place-items-center rounded-lg border border-pw-line bg-white text-pw-ink hover:bg-pw-brand-soft focus-visible:outline-2 focus-visible:outline-pw-brand aria-expanded:border-pw-brand aria-expanded:bg-pw-brand-soft aria-expanded:text-pw-brand-deep">
          <svg aria-hidden="true" className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 5h16l-6 7v5l-4 2v-7z" />
          </svg>
          {activeAdvancedFilters > 0 ? (
            <span aria-hidden="true" className="absolute -top-1 -right-1 grid size-4 place-items-center rounded-full bg-pw-brand-deep text-[10px] font-bold text-white">{activeAdvancedFilters}</span>
          ) : null}
        </button>
        <button type="button" aria-label="Limpiar filtros" title="Limpiar filtros" onClick={() => {
          setDateResetKey((key) => key + 1);
          setAdvancedDraft(null);
          update({ hasPendingSelection: false, startDate: "", endDate: "", saleStatusId: "", salePaymentStatusId: "", saleChannelId: "", productCode: "", clientName: "", clientPhone: "", clientInstagramUser: "", clientMessengerUser: "" });
        }} className="grid size-11 place-items-center rounded-lg border border-pw-line bg-white text-pw-ink hover:bg-pw-brand-soft focus-visible:outline-2 focus-visible:outline-pw-brand">
          <svg aria-hidden="true" className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 11a8 8 0 1 1 1.9 6.2M4 5v6h6" />
          </svg>
        </button>
      </div>
      <div id="sales-advanced-filters" hidden={!showAdvanced} className="col-span-full border-t border-pw-line pt-3">
        {showAdvanced ? (
          <AdvancedSalesFilters filters={advancedValues} onChange={updateAdvanced}
            hasPendingSelection={filters.hasPendingSelection}
            onPendingSelectionChange={(hasPendingSelection) => update({ hasPendingSelection })} />
        ) : null}
      </div>
    </FilterBar>
    {loading ? <LoadingState /> : null}
    {!loading && error?.forbidden ? <EmptyState title="Acceso restringido" description="No tienes permiso para consultar las ventas." action={<Link to="/">Volver al inicio</Link>} /> : null}
    {!loading && error && !error.forbidden ? <ErrorState title="No pudimos cargar las ventas" description={error.message} onRetry={() => setRetry((value) => value + 1)} /> : null}
    {!loading && !error && result?.totalCount === 0 ? <EmptyState title={activeAdvancedFilters ? "No hay ventas que coincidan" : "No hay ventas en este periodo"} description={activeAdvancedFilters ? "Ajusta los filtros o amplía el rango de fechas." : "Prueba con otras fechas o registra una venta nueva."} action={<Link to="/sales/new" className="inline-flex min-h-11 items-center rounded-lg bg-pw-brand px-4 font-extrabold text-white">Registrar venta</Link>} /> : null}
    {!loading && !error && result && result.totalCount > 0 ? <>
      <section aria-label="Resultados de ventas" className="space-y-3">
        <p className="px-1 text-sm font-bold text-pw-ink">
          {saleCount.format(result.totalCount)} {result.totalCount === 1 ? "venta" : "ventas"}
        </p>
        <SalesTable sales={result.items} onClient={setClientId} />
        <Pagination appearance="panel" page={result.page} totalPages={result.totalPages} onPageChange={(page) => update({ page })} />
      </section>
    </> : null}
    {clientId !== null ? <ShipmentClientDialog key={clientId} clientId={clientId} isAdmin={isAdmin} request={request} onClose={() => setClientId(null)} /> : null}
  </div>;
}

function AdvancedSalesFilters({ filters, onChange, hasPendingSelection, onPendingSelectionChange }: {
  filters: AdvancedFilters;
  onChange: (key: keyof AdvancedFilters, value: string) => void;
  hasPendingSelection: boolean;
  onPendingSelectionChange: (enabled: boolean) => void;
}) {
  const inputClass = "min-h-11 w-full rounded-lg border border-pw-line bg-white px-3 text-sm font-medium text-pw-ink focus-visible:outline-2 focus-visible:outline-pw-brand";
  return <div className="grid items-end gap-3 min-[375px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
    <label className="grid min-w-0 gap-1.5 text-xs font-extrabold text-pw-muted">
      Código de producto
      <input name="productCode" inputMode="numeric" maxLength={10} value={filters.productCode} onChange={(event) => onChange("productCode", event.target.value)} className={inputClass} />
    </label>
    <label className="grid min-w-0 gap-1.5 text-xs font-extrabold text-pw-muted">
      Nombre de clienta
      <input name="clientName" maxLength={150} value={filters.clientName} onChange={(event) => onChange("clientName", event.target.value)} className={inputClass} />
    </label>
    <label className="grid min-w-0 gap-1.5 text-xs font-extrabold text-pw-muted">
      Teléfono
      <input name="clientPhone" type="tel" maxLength={32} value={filters.clientPhone} onChange={(event) => onChange("clientPhone", event.target.value)} className={inputClass} />
    </label>
    <label className="grid min-w-0 gap-1.5 text-xs font-extrabold text-pw-muted">
      Usuario de Instagram
      <input name="clientInstagramUser" maxLength={150} value={filters.clientInstagramUser} onChange={(event) => onChange("clientInstagramUser", event.target.value)} className={inputClass} />
    </label>
    <label className="grid min-w-0 gap-1.5 text-xs font-extrabold text-pw-muted">
      Usuario de Messenger
      <input name="clientMessengerUser" maxLength={150} value={filters.clientMessengerUser} onChange={(event) => onChange("clientMessengerUser", event.target.value)} className={inputClass} />
    </label>
    <label htmlFor="sale-pending-selection" className="grid min-w-0 gap-1.5 text-xs font-extrabold text-pw-muted">
      Selección pendiente
      <SelectControl id="sale-pending-selection" aria-label="Selección pendiente"
        value={hasPendingSelection ? "true" : ""}
        options={[{ value: "", label: "Todas" }, { value: "true", label: "Solo pendientes" }]}
        onChange={(event) => onPendingSelectionChange(event.target.value === "true")} />
    </label>
  </div>;
}
