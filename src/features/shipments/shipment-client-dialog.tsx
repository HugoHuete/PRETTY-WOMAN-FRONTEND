import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { StatusBadge } from "../../shared/ui/status-badge";
import { blockSaleClient, getSaleClient, type AuthRequest } from "../sales/sales-api";
import type { SaleClient } from "../sales/sales-types";

export function ShipmentClientDialog({ clientId, isAdmin, request, onClose }: {
  clientId: number;
  isAdmin: boolean;
  request: AuthRequest;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const blocking = useRef(false);
  const reasonInput = useRef<HTMLTextAreaElement>(null);
  const [client, setClient] = useState<SaleClient | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [blockError, setBlockError] = useState("");

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useEffect(() => {
    let active = true;
    void getSaleClient(request, clientId).then(
      (data) => { if (active) setClient(data); },
      () => { if (active) setLoadError(true); },
    );
    return () => { active = false; };
  }, [clientId, request, retry]);

  useEffect(() => {
    if (confirming) reasonInput.current?.focus();
  }, [confirming]);

  const block = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const blockedReason = reason.trim();
    if (!isAdmin || !client || client.isBlocked || !blockedReason || blocking.current) return;
    blocking.current = true;
    setBusy(true);
    setBlockError("");
    try {
      await blockSaleClient(request, client.id, blockedReason);
      setClient({ ...client, isBlocked: true, blockedReason });
      setConfirming(false);
    } catch (error) {
      setBlockError(error instanceof Error ? error.message : "No se pudo bloquear a la clienta.");
    } finally {
      blocking.current = false;
      setBusy(false);
    }
  };

  const contactFields = [
    { label: "Teléfono", value: client?.phone },
    { label: "Instagram", value: client?.instagram },
    { label: "Messenger", value: client?.messenger },
    { label: "Dirección", value: client?.address },
  ].filter(({ value }) => value?.trim());
  const actionClass = "min-h-11 rounded-lg border border-pw-line px-3.5 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pw-brand-deep disabled:opacity-50";

  return createPortal(
    <dialog ref={dialog} aria-labelledby="shipment-client-title" onCancel={(event) => {
      event.preventDefault();
      if (!blocking.current) onClose();
    }} className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl border border-pw-line bg-pw-surface p-0 text-pw-ink shadow-xl backdrop:bg-black/50">
      <header className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-pw-line bg-pw-surface px-4 py-4 sm:px-6">
        <div className="min-w-0">
          <h2 id="shipment-client-title" className="break-words text-xl font-extrabold tracking-tight">
            {client?.name ?? "Detalle de la clienta"}
          </h2>
          {client && (
            <div className="mt-2">
              <StatusBadge tone={client.isBlocked ? "danger" : "success"}>{client.isBlocked ? "Bloqueada" : "Activa"}</StatusBadge>
            </div>
          )}
        </div>
        <button type="button" aria-label="Cerrar ficha" disabled={busy} onClick={onClose}
          className="grid size-11 shrink-0 place-items-center rounded-lg border border-pw-line text-xl text-pw-muted hover:bg-pw-canvas hover:text-pw-ink focus-visible:outline-2 focus-visible:outline-pw-brand-deep disabled:opacity-50">×</button>
      </header>
      {loadError && (
        <div className="space-y-3 px-4 py-5 sm:px-6">
          <p role="alert" className="text-sm">No se pudo cargar la ficha de la clienta.</p>
          <button type="button" className={`${actionClass} hover:bg-pw-canvas`} onClick={() => {
            setLoadError(false);
            setRetry((value) => value + 1);
          }}>Reintentar</button>
        </div>
      )}
      {!client && !loadError && <p className="px-4 py-5 text-sm text-pw-muted sm:px-6" role="status">Cargando ficha…</p>}
      {client && (
        <>
          <section aria-labelledby="shipment-client-contact" className="px-4 py-5 sm:px-6">
            <h3 id="shipment-client-contact" className="text-sm font-bold">Datos de contacto</h3>
            {contactFields.length ? (
              <dl className="mt-2 divide-y divide-pw-line">
                {contactFields.map(({ label, value }) => (
                  <div key={label} className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-baseline gap-2 py-2 text-sm sm:grid-cols-[8rem_minmax(0,1fr)]">
                    <dt className="text-pw-muted">{label}</dt>
                    <dd className="whitespace-pre-wrap font-semibold [overflow-wrap:anywhere]">{value?.trim()}</dd>
                  </div>
                ))}
              </dl>
            ) : <p className="mt-2 text-sm text-pw-muted">Sin datos de contacto registrados.</p>}
            {client.comments?.trim() && (
              <div className="mt-4 border-t border-pw-line pt-3">
                <h3 className="text-sm font-bold">Comentarios</h3>
                <p className="mt-1 whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{client.comments.trim()}</p>
              </div>
            )}
            {client.isBlocked && client.blockedReason?.trim() && (
              <div className="mt-4 rounded-lg border border-pw-line bg-pw-canvas p-3">
                <h3 className="text-sm font-bold">Motivo del bloqueo</h3>
                <p className="mt-1 whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{client.blockedReason.trim()}</p>
              </div>
            )}
          </section>
          {isAdmin && !client.isBlocked && (
            <footer className="border-t border-pw-line bg-pw-canvas px-4 py-3 sm:px-6">
              {confirming ? (
                <form onSubmit={block} className="space-y-3">
                  <label className="grid gap-1.5 text-sm font-bold">
                    Motivo del bloqueo
                    <textarea ref={reasonInput} required disabled={busy} rows={3} value={reason} onChange={(event) => setReason(event.target.value)} className="rounded-lg border border-pw-line bg-pw-surface px-3 py-2 font-normal focus-visible:outline-2 focus-visible:outline-pw-brand-deep" />
                  </label>
                  {blockError && <p role="alert" className="text-sm">{blockError}</p>}
                  <div className="flex flex-wrap justify-end gap-2">
                    <button type="button" disabled={busy} onClick={() => { setConfirming(false); setReason(""); setBlockError(""); }} className={`${actionClass} bg-pw-surface hover:bg-pw-canvas`}>Cancelar</button>
                    <button type="submit" disabled={busy || !reason.trim()} className={`${actionClass} border-red-700 bg-red-700 text-white hover:bg-red-800`}>{busy ? "Bloqueando…" : "Confirmar bloqueo"}</button>
                  </div>
                </form>
              ) : (
                <div className="flex justify-end">
                  <button type="button" onClick={() => setConfirming(true)} className={`${actionClass} border-red-200 bg-pw-surface text-red-700 hover:bg-red-50 [[data-theme=dark]_&]:text-red-300 [[data-theme=dark]_&]:hover:bg-red-950`}>Bloquear clienta</button>
                </div>
              )}
            </footer>
          )}
        </>
      )}
    </dialog>,
    document.body,
  );
}
