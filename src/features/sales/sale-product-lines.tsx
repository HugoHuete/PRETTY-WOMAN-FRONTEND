import { ZoomableImage } from "../../shared/ui/zoomable-image";
import { useState } from "react";
import type { SaleDraftLine, SaleManualDiscountType } from "./sale-product-types";
import { discountSourceIds } from "./sales-types";
import { SelectControl, type SelectOption } from "../../shared/ui/select-control";
import type { ProductVariantDTO } from "../products/product-types";
import { SaleDiscountDialog } from "./sale-discount-dialog";
import { SaleDiscountButton } from "./sale-discount-button";

const money = new Intl.NumberFormat("es-NI", { style: "currency", currency: "NIO" });

function lineTotal(line: SaleDraftLine) {
  return (line.unitPrice - line.discountAmount) * line.quantity;
}

export function SaleProductLines({
  lines,
  allowSelection,
  onChange,
  onChangeVariant,
  onRemove,
}: {
  lines: SaleDraftLine[];
  allowSelection: boolean;
  onChange: (lines: SaleDraftLine[]) => void;
  onChangeVariant: (currentVariantId: number, variant: ProductVariantDTO) => void;
  onRemove: (id: number) => void;
}) {
  const [discountLineId, setDiscountLineId] = useState<number | null>(null);
  const update = (id: number, patch: Partial<SaleDraftLine>) => {
    onChange(lines.map((line) => line.productVariantId === id ? { ...line, ...patch } : line));
  };

  const removeButton = (line: SaleDraftLine) => (
    <button
      type="button"
      onClick={() => onRemove(line.productVariantId)}
      aria-label={`Quitar ${line.presentationName} de la venta`}
      title="Quitar de la venta"
      className="grid min-h-10 min-w-10 shrink-0 place-items-center rounded-lg text-red-700 hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pw-brand"
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 7h16" />
        <path d="M10 11v6M14 11v6" />
        <path d="m5 7 1 13h12l1-13M9 7V4h6v3" />
      </svg>
    </button>
  );

  const quantityControl = (line: SaleDraftLine, mobile = false) => (
    <input
      aria-label={`Cantidad de ${line.presentationName}`}
      type="number"
      min="1"
      max={line.availableQuantity}
      value={line.quantity}
      onChange={(event) => update(line.productVariantId, {
        quantity: Math.max(1, Math.min(line.availableQuantity, Number(event.target.value) || 1)),
      })}
      className={`min-h-10 rounded-lg border border-pw-line px-2 text-center text-sm tabular-nums text-pw-ink focus:border-pw-brand focus:outline-none focus:ring-2 focus:ring-pw-brand-soft ${mobile ? "w-full" : "w-16"}`}
    />
  );

  const selectionControl = (line: SaleDraftLine, mobile = false) => (
    <label className={`flex min-h-10 items-center gap-2 text-xs font-semibold text-pw-ink ${mobile ? "rounded-lg border border-pw-line px-3" : "justify-center"}`}>
      <input
        type="checkbox"
        checked={line.forSelection}
        disabled={!allowSelection && !line.forSelection}
        onChange={(event) => update(line.productVariantId, { forSelection: event.target.checked })}
        aria-label={`Marcar ${line.presentationName} para selección de la clienta`}
        className="h-4 w-4 rounded border-pw-line accent-pw-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pw-brand"
      />
      {mobile ? "Para selección" : null}
    </label>
  );

  const applyDiscount = (
    variantId: number,
    discountAmount: number,
    type: SaleManualDiscountType | null,
    value: number | null,
  ) => {
    const line = lines.find((candidate) => candidate.productVariantId === variantId);
    if (!line) return;
    const hasCampaign = line.campaignId != null && (line.campaignDiscountAmount ?? 0) > 0;
    update(variantId, {
      discountAmount: discountAmount > 0 ? discountAmount : (hasCampaign ? (line.campaignDiscountAmount ?? 0) : 0),
      discountSourceId: discountAmount > 0
        ? discountSourceIds.manual
        : (hasCampaign ? discountSourceIds.campaign : discountSourceIds.none),
      discountCampaignId: discountAmount > 0 ? null : (hasCampaign ? line.campaignId ?? null : null),
      manualDiscountType: discountAmount > 0 ? type : null,
      manualDiscountValue: discountAmount > 0 ? value : null,
    });
  };

  const discountButton = (line: SaleDraftLine) => {
    return <SaleDiscountButton line={line} onClick={() => setDiscountLineId(line.productVariantId)} />;
  };

  const sizeOptions = (line: SaleDraftLine): SelectOption[] => line.presentationVariants.map((variant) => {
    const selected = variant.id === line.productVariantId;
    const alreadyAdded = lines.some((candidate) => candidate.productVariantId === variant.id && !selected);
    const unavailable = variant.availableQuantity <= 0 && !selected;
    const sizeName = variant.sizeName || "Talla única";
    return {
      value: String(variant.id),
      label: `${sizeName}${unavailable ? " · Sin stock" : alreadyAdded ? " · Ya agregada" : ""}`,
      disabled: unavailable || alreadyAdded,
    };
  });

  const changeVariant = (line: SaleDraftLine, variantId: string) => {
    const variant = line.presentationVariants.find((candidate) => String(candidate.id) === variantId);
    if (variant && variant.id !== line.productVariantId) onChangeVariant(line.productVariantId, variant);
  };

  const showSelection = allowSelection || lines.some((line) => line.forSelection);

  if (!lines.length) {
    return (
      <div className="rounded-lg bg-pw-canvas px-4 py-4 text-sm">
        <p className="text-pw-muted">Busca una prenda por código o importa un carrito para empezar.</p>
      </div>
    );
  }

  return (
    <>
      <div className="hidden rounded-xl border border-pw-line @min-[49rem]:block">
        <table className="w-full border-collapse text-left text-sm">
          <caption className="sr-only">Prendas agregadas a la venta</caption>
          <thead className="bg-pw-canvas text-xs font-bold text-pw-muted">
            <tr>
              <th scope="col" className="rounded-tl-xl px-4 py-3">Prenda</th>
              <th scope="col" className="w-24 px-2 py-3">Talla</th>
              {showSelection ? <th scope="col" className="px-2 py-3 text-center">Selección</th> : null}
              <th scope="col" className="px-3 py-3">Precio c/u</th>
              <th scope="col" className="px-2 py-3 text-center">Stock</th>
              <th scope="col" className="px-3 py-3 text-center">Cantidad</th>
              <th scope="col" className="px-3 py-3">Descuento c/u</th>
              <th scope="col" className="px-3 py-3 text-right">Total</th>
              <th scope="col" className="rounded-tr-xl px-3 py-3"><span className="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-pw-line">
            {lines.map((line) => (
              <tr key={line.productVariantId} className="align-middle even:bg-pw-canvas/45 focus-within:bg-pw-brand-soft/30">
                <th scope="row" className="max-w-64 px-4 py-4 font-semibold text-pw-ink">
                  <div className="flex items-center gap-3">
                    {line.imageUrl ? (
                      <ZoomableImage src={line.imageUrl} name={`Código ${line.productCode} · ${line.presentationName}`} className="h-16 w-12 shrink-0 rounded-lg" />
                    ) : (
                      <div role="img" aria-label="Sin imagen" className="grid h-16 w-12 shrink-0 place-items-center rounded-lg bg-pw-canvas px-1 text-center text-[10px] font-medium text-pw-muted">Sin imagen</div>
                    )}
                    <span className="min-w-0">
                      <span className="block font-extrabold tabular-nums text-pw-ink">{line.productCode}</span>
                      <span className="mt-0.5 block wrap-anywhere text-xs font-medium text-pw-muted">{line.presentationName}</span>
                    </span>
                  </div>
                </th>
                <td className="w-24 px-2 py-4">
                  {line.presentationVariants?.length ? (
                    <label className="grid max-w-20 gap-1 text-xs font-extrabold text-pw-brand-deep">
                      <span className="sr-only">Cambiar talla de {line.presentationName}</span>
                      <SelectControl
                        id={`sale-size-desktop-${line.productVariantId}`}
                        value={String(line.productVariantId)}
                        options={sizeOptions(line)}
                        onChange={(event) => changeVariant(line, event.target.value)}
                        aria-label={`Cambiar talla de ${line.presentationName}`}
                        portal
                      />
                    </label>
                  ) : <span className="text-sm font-bold text-pw-ink">{line.sizeName || "Talla única"}</span>}
                </td>
                {showSelection ? <td className="px-2 py-3">{selectionControl(line)}</td> : null}
                <td className="whitespace-nowrap px-3 py-4 tabular-nums text-pw-muted">{money.format(line.unitPrice)}</td>
                <td className="px-2 py-4 text-center tabular-nums text-pw-muted">{line.availableQuantity}</td>
                <td className="px-2 py-4 text-center">{quantityControl(line)}</td>
                <td className="px-3 py-4">
                  {line.forSelection
                    ? <span className="text-xs text-pw-muted">Se define al elegir</span>
                    : discountButton(line)}
                </td>
                <td className="whitespace-nowrap px-3 py-4 text-right font-extrabold tabular-nums text-pw-ink">
                  {line.forSelection ? <span className="text-xs font-medium text-pw-muted">Sin cobrar</span> : money.format(lineTotal(line))}
                </td>
                <td className="px-1 py-3 text-right">
                  {removeButton(line)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="divide-y divide-pw-line rounded-xl border border-pw-line @min-[49rem]:hidden">
        {lines.map((line) => (
          <li key={line.productVariantId} className="space-y-3 p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                {line.imageUrl ? (
                  <ZoomableImage src={line.imageUrl} name={`Código ${line.productCode} · ${line.presentationName}`} className="h-14 w-11 shrink-0 rounded-lg" />
                ) : (
                  <div role="img" aria-label="Sin imagen" className="grid h-14 w-11 shrink-0 place-items-center rounded-lg bg-pw-canvas px-1 text-center text-[10px] font-medium text-pw-muted">Sin imagen</div>
                )}
                <div className="min-w-0">
                  <h3 className="font-extrabold tabular-nums text-pw-ink">{line.productCode}</h3>
                  <p className="mt-0.5 wrap-anywhere text-xs text-pw-muted">{line.presentationName}</p>
                  <p className="mt-1 text-sm text-pw-muted">{money.format(line.unitPrice)} c/u · {line.availableQuantity} {line.availableQuantity === 1 ? "disponible" : "disponibles"}</p>
                </div>
              </div>
              {removeButton(line)}
            </div>
            {showSelection && (allowSelection || line.forSelection) ? selectionControl(line, true) : null}
            <div className="grid grid-cols-2 items-start gap-2 @min-[29rem]:grid-cols-3">
              {line.presentationVariants?.length ? (
                <label className="grid gap-1 text-xs font-extrabold text-pw-brand-deep">
                  Cambiar talla
                  <SelectControl
                    id={`sale-size-mobile-${line.productVariantId}`}
                    value={String(line.productVariantId)}
                    options={sizeOptions(line)}
                    onChange={(event) => changeVariant(line, event.target.value)}
                    aria-label={`Cambiar talla de ${line.presentationName}`}
                  />
                </label>
              ) : <p className="text-sm text-pw-muted">Talla: {line.sizeName || "Talla única"}</p>}
              <label className="grid gap-1 text-xs font-extrabold text-pw-muted">
                Cantidad
                {quantityControl(line, true)}
              </label>
              <div className="col-span-2 grid content-start gap-1 text-xs font-extrabold text-pw-muted @min-[29rem]:col-span-1">
                <span>Descuento c/u</span>
                {line.forSelection
                  ? <span className="flex min-h-10 items-center text-xs font-medium text-pw-muted">Se define al elegir</span>
                  : discountButton(line)}
              </div>
            </div>
            <div className="flex flex-wrap justify-between gap-x-3 border-t border-pw-line pt-2 text-sm">
              <span className="font-bold text-pw-muted">Total de la prenda</span>
              <strong className="tabular-nums text-pw-ink">{line.forSelection ? "Sin cobrar" : money.format(lineTotal(line))}</strong>
            </div>
          </li>
        ))}
      </ul>
      <SaleDiscountDialog
        line={lines.find((line) => line.productVariantId === discountLineId) ?? null}
        onClose={() => setDiscountLineId(null)}
        onApply={applyDiscount}
      />
    </>
  );
}
