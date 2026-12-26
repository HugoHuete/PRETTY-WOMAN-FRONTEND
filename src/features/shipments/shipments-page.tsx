import { DateFilter } from "../../shared/ui/date-filter";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/auth-provider";
import { usePageActions } from "../../shared/layout/page-actions-context";
import { useToast } from "../../shared/ui/toast-context";
import { ConfirmDialog } from "../../shared/ui/confirm-dialog";
import { FilterBar } from "../../shared/ui/filter-bar";
import { Pagination } from "../../shared/ui/pagination";
import { EmptyState, ErrorState, LoadingState } from "../../shared/ui/screen-state";
import { SelectControl } from "../../shared/ui/select-control";
import { StatusBadge } from "../../shared/ui/status-badge";
import { getSale, getSaleMunicipalities, runSaleDeliveryAction, updateSaleDelivery } from "../sales/sales-api";
import type { PatchSaleDeliveryPayload, SaleDetail, SaleMunicipality } from "../sales/sales-types";
import { buildShipmentSearchParams, defaultShipmentFilters, readShipmentFilters } from "./shipments-filter-state";
import { getShipmentAgencies, getShipments } from "./shipments-api";
import type { Shipment, ShipmentAction } from "./shipments-types";

import { SaleCardAction } from "../sales/sale-card-action";
import { SaleDeliveryEditDialog } from "../sales/sale-delivery-edit-dialog";
import { formatDeliveryDate } from "../sales/sale-date";
import { isOpenSelectionHold, ShipmentProducts } from "./shipment-products";
import { ShipmentClientDialog } from "./shipment-client-dialog";

const currency = new Intl.NumberFormat("es-NI", { style: "currency", currency: "NIO" });
const statusLabels: Record<number, string> = {
  1: "Pendiente de despacho",
  2: "Entregada",
  3: "Cancelada",
  4: "En tránsito",
  5: "Entrega fallida",
  6: "Entregada · selección pendiente",
};
const statusTones: Record<number, "success" | "warning" | "danger" | "info" | "neutral"> = {
  1: "warning",
  2: "success",
  3: "neutral",
  4: "info",
  5: "danger",
  6: "warning",
};
const actionCopy: Record<ShipmentAction, { title: string; description: string; confirmLabel: string; toast: string }> = {
  send: { title: "¿Despachar este envío?", description: "El envío pasará a estar en tránsito. La venta debe cumplir las condiciones de pago de su agencia.", confirmLabel: "Despachar envío", toast: "El envío fue marcado como despachado." },
  complete: { title: "¿Confirmar la entrega?", description: "La entrega se cerrará y la venta quedará completada.", confirmLabel: "Confirmar entrega", toast: "La entrega quedó completada." },
  "delivered-pending-selection": { title: "¿Registrar la entrega?", description: "La clienta recibió el pedido, pero todavía hay prendas de selección pendientes de resolver.", confirmLabel: "Registrar entrega", toast: "La entrega quedó pendiente de resolver la selección." },
  fail: { title: "¿Registrar una entrega fallida?", description: "El envío dejará de estar en tránsito y sus prendas volverán a quedar reservadas.", confirmLabel: "Registrar falla", toast: "La entrega fue registrada como fallida." },
  cancel: { title: "¿Cancelar este envío?", description: "Solo se puede cancelar antes del despacho. Si hay pagos de envío, el backend validará que se hayan reembolsado.", confirmLabel: "Cancelar envío", toast: "El envío fue cancelado." },
};

function deliveryStatusName(shipment: Shipment) {
  return statusLabels[shipment.deliveryStatusId] ?? shipment.deliveryStatusName ?? "Estado desconocido";
}

function paidAmount(amounts: number[]) {
  return Math.round((amounts.reduce((total, amount) => total + amount, 0) + Number.EPSILON) * 100) / 100;
}

function roundMoney(amount: number) {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

function amountCovered(actual: number, expected: number) {
  return Math.round((actual + Number.EPSILON) * 100) >= Math.round((expected + Number.EPSILON) * 100);
}

function signedAmount(directionId: number, amount: number) {
  return directionId === 2 ? -amount : amount;
}

export function ShipmentsPage() {
  const { request, session } = useAuth();
  const [clientId, setClientId] = useState<number | null>(null);
  const { setAction, setHeading } = usePageActions();
  const { showToast } = useToast();
  const [params, setParams] = useSearchParams();
  const [dateResetKey, setDateResetKey] = useState(0);
  const filters = useMemo(() => readShipmentFilters(params), [params]);
  const hasActiveFilters = Boolean(
    filters.clientSearch
    || filters.deliveryAgencyId
    || filters.deliveryStatusId
    || filters.date !== defaultShipmentFilters().date
  );
  const [searchInput, setSearchInput] = useState(filters.clientSearch);
  const [result, setResult] = useState<Awaited<ReturnType<typeof getShipments>> | null>(null);
  const [agencies, setAgencies] = useState<Awaited<ReturnType<typeof getShipmentAgencies>>>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [saleDetail, setSaleDetail] = useState<SaleDetail | null>(null);
  const [saleDetailError, setSaleDetailError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [agencyLoading, setAgencyLoading] = useState(true);
  const [agencyError, setAgencyError] = useState<string | null>(null);
  const [municipalities, setMunicipalities] = useState<SaleMunicipality[] | null>(null);
  const [municipalityError, setMunicipalityError] = useState<string | null>(null);
  const [catalogRetry, setCatalogRetry] = useState(0);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<{ message: string; forbidden: boolean } | null>(null);
  const [retry, setRetry] = useState(0);
  const [pendingAction, setPendingAction] = useState<ShipmentAction | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const isAdmin = session?.user.roles.includes("Admin") ?? false;

  useEffect(() => {
    setHeading({ title: "Envíos", breadcrumbs: null });
    setAction(isAdmin ? <Link
      aria-label="Conciliar agencia"
      className="pw-topbar-create-action inline-flex min-h-10 items-center rounded-lg bg-pw-brand px-4 text-sm font-extrabold text-white hover:bg-pw-brand-deep focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pw-brand-deep"
      to="/shipments/reconciliation"
    >
      <span aria-hidden="true" className="mr-1 text-lg leading-none">↔</span>
      Conciliar agencia
    </Link> : null);
    return () => {
      setHeading(null);
      setAction(null);
    };
  }, [isAdmin, setAction, setHeading]);

  useEffect(() => {
    setSearchInput(filters.clientSearch);
  }, [filters.clientSearch]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      if (searchInput.trim() !== filters.clientSearch) {
        setParams(buildShipmentSearchParams({ ...filters, page: 1, clientSearch: searchInput.trim() }));
      }
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [filters, searchInput, setParams]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void getShipments(request, filters)
      .then((page) => {
        if (!active) return;
        setResult(page);
        if (!page.items.some((item) => item.id === selectedId)) {
          setSelectedId(page.items[0]?.id ?? null);
        }
      })
      .catch((caught: unknown) => {
        if (!active) return;
        setError({
          message: caught instanceof Error ? caught.message : "No se pudieron cargar los envíos.",
          forbidden: caught instanceof Error && "status" in caught && caught.status === 403,
        });
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [filters, request, retry]);

  useEffect(() => {
    let active = true;
    setAgencyLoading(true);
    setAgencyError(null);
    void getShipmentAgencies(request)
      .then((items) => { if (active) setAgencies(items); })
      .catch(() => {
        if (!active) return;
        setAgencies([]);
        setAgencyError("No se pudieron cargar las agencias.");
      })
      .finally(() => { if (active) setAgencyLoading(false); });
    return () => { active = false; };
  }, [request, catalogRetry]);

  useEffect(() => {
    if (!editing) return;
    let active = true;
    setMunicipalities(null);
    setMunicipalityError(null);
    void getSaleMunicipalities(request)
      .then((items) => { if (active) setMunicipalities(items); })
      .catch(() => { if (active) setMunicipalityError("No se pudieron cargar los municipios."); });
    return () => { active = false; };
  }, [request, editing, catalogRetry]);

  const selected = result?.items.find((item) => item.id === selectedId) ?? result?.items[0] ?? null;

  useEffect(() => {
    if (!selected) {
      setSaleDetail(null);
      setSaleDetailError(null);
      return undefined;
    }
    let active = true;
    setSaleDetail(null);
    setSaleDetailError(null);
    void getSale(request, selected.saleId)
      .then((sale) => { if (active) setSaleDetail(sale); })
      .catch((caught: unknown) => {
        if (active) setSaleDetailError(caught instanceof Error ? caught.message : "No se pudieron consultar los datos de la venta.");
      });
    return () => { active = false; };
  }, [request, retry, selected?.id, selected?.saleId]);

  const update = (patch: Partial<typeof filters>) => {
    setParams(buildShipmentSearchParams({ ...filters, ...patch, page: patch.page ?? 1 }));
  };
  const clearFilters = () => {
    setDateResetKey((key) => key + 1);
    setSearchInput("");
    setParams(buildShipmentSearchParams({ ...filters, page: 1, clientSearch: "", date: defaultShipmentFilters().date, deliveryAgencyId: "", deliveryStatusId: "" }));
  };
  const updateDate = (value: string) => setParams(buildShipmentSearchParams({ ...filters, page: 1, date: value }));
  const productPaid = saleDetail ? paidAmount(saleDetail.paymentMovements.map((movement) => signedAmount(movement.movementDirectionId, movement.productAmount))) : 0;
  const selectedDelivery = saleDetail?.deliveries.find((delivery) => delivery.id === selected?.id) ?? null;
  const shippingPaid = selectedDelivery && saleDetail
    ? paidAmount(saleDetail.paymentMovements.filter((movement) => movement.saleDeliveryId === selectedDelivery.id).map((movement) => signedAmount(movement.movementDirectionId, movement.shippingAmount)))
    : 0;
  const canSend = Boolean(selectedDelivery && saleDetail && (
    selectedDelivery.deliveryAgencyCanCollectCashOnDelivery
    || (amountCovered(productPaid, saleDetail.total) && amountCovered(shippingPaid, selectedDelivery.shippingChargedToClient))
  ));
  const hasOpenSelection = saleDetail ? saleDetail.selectionHolds.some(isOpenSelectionHold) : false;
  const canComplete = Boolean(selectedDelivery && saleDetail
    && amountCovered(productPaid, saleDetail.total)
    && amountCovered(shippingPaid, selectedDelivery.shippingChargedToClient));
  const isCodDelivery = selectedDelivery?.deliveryAgencyCanCollectCashOnDelivery ?? false;
  const requiresCodReconciliation = Boolean(isCodDelivery && selected && selected.amountToCollect > 0);
  const productBalance = saleDetail ? Math.max(0, roundMoney(saleDetail.total - productPaid)) : 0;
  const shippingBalance = selectedDelivery ? Math.max(0, roundMoney(selectedDelivery.shippingChargedToClient - shippingPaid)) : 0;

  const startAction = (action: ShipmentAction) => {
    setActionError(null);
    setPendingAction(action);
  };

  const dateInput = (id: string, label: string, value: string, onChange: (value: string) => void) => <label htmlFor={id} className="grid min-w-40 flex-1 gap-1.5 text-xs font-extrabold text-pw-muted">
    {label}
    <DateFilter resetKey={dateResetKey} id={id} value={value} onChange={onChange} />
  </label>;

  const confirmAction = async () => {
    if (!selected || !pendingAction) return;
    setActionBusy(true);
    setActionError(null);
    try {
      await runSaleDeliveryAction(request, selected.saleId, selected.id, pendingAction);
      setPendingAction(null);
      setRetry((value) => value + 1);
      showToast({ tone: "success", title: actionCopy[pendingAction].toast });
    } catch (caught: unknown) {
      const message = caught instanceof Error ? caught.message : "No se pudo actualizar el envío.";
      setActionError(message);
      showToast({ tone: "error", title: "No pudimos actualizar el envío", detail: message });
    } finally {
      setActionBusy(false);
    }
  };

  const saveDelivery = async (payload: PatchSaleDeliveryPayload) => {
    if (!selected || !selectedDelivery || actionBusy) return false;
    setActionBusy(true);
    setActionError(null);
    try {
      await updateSaleDelivery(request, selected.saleId, selectedDelivery.id, payload);
      if (payload.deliveryDate && filters.date && payload.deliveryDate !== filters.date)
        update({ date: payload.deliveryDate });
      setRetry((value) => value + 1);
      showToast({ tone: "success", title: "Envío actualizado." });
      return true;
    } catch (caught: unknown) {
      setActionError(caught instanceof Error ? caught.message : "No se pudo actualizar el envío.");
      return false;
    } finally {
      setActionBusy(false);
    }
  };

  const searchControl = <label htmlFor="shipment-client-search" className="grid min-w-64 flex-[2] gap-1.5 text-xs font-extrabold text-pw-muted">
    Buscar clienta
    <input
      id="shipment-client-search"
      type="search"
      value={searchInput}
      onChange={(event) => setSearchInput(event.target.value)}
      onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }}
      placeholder="Nombre, teléfono, Instagram o Messenger"
      autoComplete="off"
      className="min-h-11 rounded-lg border border-pw-line bg-pw-surface px-3 text-sm text-pw-ink focus-visible:outline-2 focus-visible:outline-pw-brand"
    />
  </label>;
  const agencyControl = <label htmlFor="shipment-agency" className="grid min-w-48 flex-1 gap-1.5 text-xs font-extrabold text-pw-muted">
    Agencia
    <SelectControl
      id="shipment-agency"
      aria-label="Agencia"
      value={filters.deliveryAgencyId}
      disabled={agencyLoading}
      options={[{ value: "", label: "Todas las agencias" }, ...agencies.map((agency) => ({ value: String(agency.id), label: agency.name }))]}
      onChange={(event) => update({ deliveryAgencyId: event.target.value })}
    />
  </label>;
  const statusControl = <label htmlFor="shipment-status" className="grid min-w-52 flex-1 gap-1.5 text-xs font-extrabold text-pw-muted">
    Estado
    <SelectControl
      id="shipment-status"
      aria-label="Estado"
      value={filters.deliveryStatusId}
      options={[
        { value: "", label: "Todos los estados" },
        { value: "1", label: statusLabels[1] },
        { value: "4", label: statusLabels[4] },
        { value: "6", label: statusLabels[6] },
        { value: "2", label: statusLabels[2] },
        { value: "5", label: statusLabels[5] },
        { value: "3", label: statusLabels[3] },
      ]}
      onChange={(event) => update({ deliveryStatusId: event.target.value })}
    />
  </label>;

  return <div className="space-y-5">
    <FilterBar aria-label="Filtros de envíos" onSubmit={(event) => event.preventDefault()}>
      {searchControl}
      {dateInput("shipment-date", "Fecha", filters.date, updateDate)}
      {agencyControl}{statusControl}
      {hasActiveFilters ? <button type="button" onClick={clearFilters} className="min-h-11 rounded-lg border border-pw-line px-3 text-sm font-bold text-pw-ink hover:bg-pw-canvas">Limpiar filtros</button> : null}
    </FilterBar>

    {loading ? <LoadingState /> : null}
    {!loading && error?.forbidden ? <EmptyState title="Acceso restringido" description="No tienes permiso para consultar los envíos." action={<Link to="/" className="underline underline-offset-4">Volver al inicio</Link>} /> : null}
    {!loading && error && !error.forbidden ? <ErrorState title="No pudimos cargar los envíos" description={error.message} onRetry={() => setRetry((value) => value + 1)} /> : null}
    {!loading && !error && result?.totalCount === 0 ? <EmptyState title="No hay envíos que coincidan" description={hasActiveFilters ? "Prueba con otra clienta, fecha, agencia o estado." : "No hay envíos registrados para esta fecha."} action={hasActiveFilters ? <button type="button" onClick={clearFilters} className="min-h-11 rounded-lg bg-pw-brand px-4 font-extrabold text-white">Limpiar filtros</button> : undefined} /> : null}

    {!loading && !error && result && result.totalCount > 0 ? <>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(19rem,0.65fr)]">
        <section className="min-w-0 space-y-3" aria-label="Resultados de envíos">
          <div className="overflow-x-auto rounded-xl border border-pw-line bg-pw-surface">
            <table aria-label="Envíos registrados" className="w-full min-w-[36rem] text-left text-sm">
              <thead className="bg-pw-canvas text-xs text-pw-muted">
                <tr>{["Envío", "Venta", "Clienta", "Destino", "Agencia", "Estado"].map((heading) => <th key={heading} scope="col" className="border-b border-pw-line px-3 py-3 font-bold">{heading}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-pw-line">
                {result.items.map((shipment) => <tr key={shipment.id} className={shipment.id === selected?.id ? "bg-pw-brand-soft" : "even:bg-pw-canvas/60 hover:bg-pw-brand-soft/50 focus-within:bg-pw-brand-soft/50"}>
                  <td className="px-3 py-3"><button type="button" aria-pressed={shipment.id === selected?.id} onClick={() => setSelectedId(shipment.id)} className="rounded-sm text-left font-extrabold tabular-nums text-pw-ink underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-pw-brand focus-visible:outline-offset-2">{shipment.code}</button><small className="mt-0.5 block whitespace-nowrap text-xs tabular-nums text-pw-muted">{formatDeliveryDate(shipment.deliveryDate, shipment.createdAt)}</small></td>
                  <td className="px-3 py-3"><Link to={`/sales/${shipment.saleId}`} className="font-bold text-pw-ink underline decoration-pw-brand/50 underline-offset-4 hover:decoration-pw-brand focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-pw-brand focus-visible:outline-offset-2">Venta #{shipment.saleId}</Link></td>
                  <td className="px-3 py-3">{shipment.clientId ? (
                    <button type="button" aria-haspopup="dialog" onClick={() => setClientId(shipment.clientId)} className="min-h-10 text-left font-semibold text-pw-brand-deep underline decoration-pw-brand/50 underline-offset-4 hover:decoration-pw-brand focus-visible:outline-2 focus-visible:outline-pw-brand">
                      {shipment.clientName || "Ver clienta"}
                    </button>
                  ) : shipment.clientName || "Clienta no disponible"}</td>
                  <td className="px-3 py-3 font-medium">{shipment.municipalityName || "—"}</td>
                  <td className="px-3 py-3">{shipment.deliveryAgencyName || "—"}</td>
                  <td className="px-3 py-3"><StatusBadge tone={statusTones[shipment.deliveryStatusId] ?? "neutral"}>{deliveryStatusName(shipment)}</StatusBadge></td>
                </tr>)}
              </tbody>
            </table>
          </div>
          <Pagination page={result.page} totalPages={result.totalPages} onPageChange={(page) => update({ page })} />
        </section>

        {selected ? <aside aria-label={`Detalle del envío ${selected.code}`} className="min-w-0 space-y-3 rounded-xl border border-pw-line bg-pw-surface p-4 sm:p-5 xl:sticky xl:top-5">
          <header>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="wrap-anywhere text-lg font-extrabold text-pw-ink">{selected.deliveryAgencyName || "Agencia no disponible"}</h2>
                <p className="mt-0.5 text-xs font-semibold tabular-nums text-pw-muted">Envío {selected.code}</p>
              </div>
              {selectedDelivery?.deliveryStatusId === 1 && saleDetail && [1, 2, 3].includes(saleDetail.saleStatusId) ? (
                <SaleCardAction action="edit" label="Editar envío" disabled={actionBusy} onClick={() => { setActionError(null); setEditing(true); }} />
              ) : null}
            </div>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <Link to={`/sales/${selected.saleId}`} className="inline-flex min-h-8 items-center text-sm font-semibold text-pw-brand-deep underline-offset-4 hover:underline">Ver venta #{selected.saleId}</Link>
              <StatusBadge tone={statusTones[selected.deliveryStatusId] ?? "neutral"}>{deliveryStatusName(selected)}</StatusBadge>
            </div>
          </header>
          <section className="border-t border-pw-line pt-3" aria-labelledby="shipment-data-title">
            <h3 id="shipment-data-title" className="text-sm font-extrabold">Datos del envío</h3>
            <dl className="mt-2 divide-y divide-pw-line rounded-lg bg-pw-canvas px-3 text-sm">
              <div className="py-2.5">
                <dt className="text-xs font-semibold text-pw-muted">Clienta</dt>
                <dd className="mt-0.5 wrap-anywhere font-bold">{selected.clientName || "Clienta no disponible"}</dd>
                <dd className="mt-0.5 wrap-anywhere text-xs text-pw-muted">
                  {[selected.clientPhone || "Sin teléfono registrado", selected.clientInstagramUser, selected.clientMessengerUser].filter(Boolean).join(" · ")}
                </dd>
              </div>
              <div className="py-2.5">
                <dt className="text-xs font-semibold text-pw-muted">Destino</dt>
                <dd className="mt-0.5 font-bold">{selected.municipalityName || "Municipio no disponible"}</dd>
                <dd className="mt-0.5 wrap-anywhere text-pw-muted">{selected.deliveryAddress || "Usar dirección registrada en la clienta"}</dd>
              </div>
            </dl>
          </section>
          <dl className="grid grid-cols-2 gap-3 border-t border-pw-line pt-3 text-sm">
            <div className="rounded-lg bg-pw-canvas px-3 py-2">
              <dt className="text-xs font-semibold text-pw-muted">Envío cobrado</dt>
              <dd className="mt-1 wrap-anywhere font-bold tabular-nums">{currency.format(selected.shippingChargedToClient)}</dd>
            </div>
            <div className="rounded-lg bg-pw-brand-soft px-3 py-2">
              <dt className="text-xs font-bold">Saldo contra entrega</dt>
              <dd className="mt-1 wrap-anywhere font-extrabold tabular-nums">{currency.format(selected.amountToCollect)}</dd>
            </div>
          </dl>
          {saleDetail?.id === selected.saleId ? <ShipmentProducts key={selected.id} sale={saleDetail} /> : null}
          {selected.comments ? <section className="border-t border-pw-line pt-4"><h3 className="font-extrabold">Nota del envío</h3><p className="mt-1 whitespace-pre-wrap text-sm text-pw-muted">{selected.comments}</p></section> : null}
          {saleDetailError ? <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950" role="status">No se pudieron cargar las prendas ni los datos de pago del envío. {saleDetailError}</p> : null}
          {saleDetail && selected.deliveryStatusId === 1 && !canSend && !selectedDelivery?.deliveryAgencyCanCollectCashOnDelivery ? <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">Para despachar, la venta y el costo del envío deben estar pagados.</p> : null}
          {selected.deliveryStatusId === 5 ? <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">Para volver a intentar la entrega, crea un nuevo envío desde la venta.</p> : null}
          <footer className="grid gap-1.5 border-t border-pw-line pt-3 empty:hidden">
            {selected.deliveryStatusId === 1 && canSend ? <button type="button" disabled={actionBusy} onClick={() => startAction("send")} className="min-h-11 rounded-lg bg-pw-brand px-3 text-sm font-extrabold text-white hover:bg-pw-brand-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pw-brand-deep disabled:opacity-60">Marcar despachada</button> : null}
            {isAdmin && selected.deliveryStatusId === 1 ? <button type="button" disabled={actionBusy} onClick={() => startAction("cancel")} className="min-h-11 justify-self-center rounded-lg px-3 text-sm font-bold text-red-700 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:opacity-60">Cancelar envío</button> : null}
            {selected.deliveryStatusId === 4 && !requiresCodReconciliation && canComplete ? <button type="button" disabled={actionBusy} onClick={() => startAction(hasOpenSelection ? "delivered-pending-selection" : "complete")} className="min-h-11 rounded-lg bg-pw-brand px-3 text-sm font-extrabold text-white hover:bg-pw-brand-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pw-brand-deep disabled:opacity-60">Confirmar entrega</button> : null}
            {selected.deliveryStatusId === 4 ? <button type="button" disabled={actionBusy} onClick={() => startAction("fail")} className="min-h-11 rounded-lg border border-pw-line px-3 text-sm font-bold hover:bg-pw-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pw-brand disabled:opacity-60">Registrar falla</button> : null}
            {selected.deliveryStatusId === 6 && canComplete && !hasOpenSelection ? <button type="button" disabled={actionBusy} onClick={() => startAction("complete")} className="min-h-11 rounded-lg bg-pw-brand px-3 text-sm font-extrabold text-white hover:bg-pw-brand-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pw-brand-deep disabled:opacity-60">Finalizar entrega</button> : null}
            {selected.deliveryStatusId === 6 && hasOpenSelection ? <p className="w-full text-sm text-pw-muted">Resuelve las prendas de selección pendientes antes de finalizar.</p> : null}
            {selected.deliveryStatusId === 4 && saleDetail && !canComplete && !requiresCodReconciliation ? <p className="w-full text-sm text-pw-muted">Completa el pago pendiente antes de confirmar: productos {currency.format(productBalance)} · envío {currency.format(shippingBalance)}.</p> : null}
          </footer>
        </aside> : null}
      </div>
    </> : null}

    {clientId !== null ? <ShipmentClientDialog key={clientId} clientId={clientId} isAdmin={isAdmin} request={request} onClose={() => setClientId(null)} /> : null}

    {editing && selectedDelivery ? <SaleDeliveryEditDialog
      key={selectedDelivery.id}
      delivery={selectedDelivery}
      catalogs={{
        agencies,
        municipalities: municipalities ?? [],
        loading: agencyLoading || (municipalities === null && !municipalityError),
        error: agencyError ?? municipalityError,
        onRetry: () => setCatalogRetry((value) => value + 1),
      }}
      busy={actionBusy}
      saveError={actionError}
      onClose={() => setEditing(false)}
      onSave={saveDelivery}
    /> : null}

    {pendingAction ? <ConfirmDialog
      open
      title={actionCopy[pendingAction].title}
      description={actionCopy[pendingAction].description}
      confirmLabel={actionCopy[pendingAction].confirmLabel}
      error={actionError}
      isPending={actionBusy}
      onConfirm={() => void confirmAction()}
      onClose={() => { if (!actionBusy) { setPendingAction(null); setActionError(null); } }}
    /> : null}
  </div>;
}
