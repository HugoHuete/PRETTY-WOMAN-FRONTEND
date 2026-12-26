import { useEffect, useState } from "react";
import { useAuth } from "../auth/auth-provider";
import type { ProductDTO } from "../products/product-types";
import { getSaleProductCatalog } from "../sales/sales-api";
import type { SaleDetail, SaleSelectionHold } from "../sales/sales-types";

export function isOpenSelectionHold(hold: SaleSelectionHold) {
  return hold.productHoldStatusId === 1 || hold.productHoldStatusId === 4;
}

export function ShipmentProducts({ sale }: { sale: SaleDetail }) {
  const { request } = useAuth();
  const [catalog, setCatalog] = useState<ProductDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const lines = [
    ...sale.productVariants.map((line) => ({ ...line, key: `sale-${line.id}`, forSelection: false })),
    ...sale.selectionHolds.filter(isOpenSelectionHold).map((hold) => ({ ...hold, key: `selection-${hold.id}`, forSelection: true })),
  ];
  const variantKey = [...new Set(lines.map((line) => line.productId))].join(",");

  useEffect(() => {
    if (!variantKey) return undefined;
    let active = true;
    setLoading(true);
    setError(false);
    void getSaleProductCatalog(request, variantKey.split(",").map(Number))
      .then((result) => { if (active) setCatalog(result); })
      .catch(() => { if (active) setError(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [request, variantKey, attempt]);

  const variants = new Map(catalog.flatMap((product) => product.presentations.flatMap((presentation) =>
    presentation.sizes.map((variant) => [variant.id, { product, presentation, variant }] as const),
  )));

  return (
    <section className="border-t border-pw-line pt-3" aria-labelledby="shipment-products-title">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h3 id="shipment-products-title" className="text-sm font-extrabold">Prendas del envío</h3>
        {lines.length > 0 ? <span className="text-xs tabular-nums text-pw-muted">{lines.reduce((total, line) => total + line.quantity, 0)} en total</span> : null}
      </div>
      {!lines.length ? <p className="mt-1 text-sm text-pw-muted">No hay prendas registradas.</p> : null}
      {lines.length > 0 && loading ? <p role="status" className="mt-1 text-sm text-pw-muted">Cargando prendas…</p> : null}
      {error ? (
        <div className="mt-1 text-sm text-pw-muted">
          <p role="status">No se pudieron cargar los datos de las prendas.</p>
          <button type="button" className="min-h-10 font-bold underline underline-offset-4" onClick={() => setAttempt((value) => value + 1)}>Reintentar</button>
        </div>
      ) : null}
      {lines.length > 0 && !loading ? (
        <ul className="mt-1 divide-y divide-pw-line">
          {lines.map((line) => {
            const match = variants.get(line.productId);
            const image = match?.presentation.primaryImageUrl || match?.product.primaryImageUrl;
            const details = [match?.presentation.name, match?.variant.sizeName].filter(Boolean).join(" · ");
            return (
              <li key={line.key} className="flex items-center gap-2 py-2">
                {image ? <img src={image} alt="" loading="lazy" className="h-11 w-9 shrink-0 rounded-md object-cover" /> : null}
                <div className="min-w-0 flex-1 wrap-anywhere">
                  <p className="text-sm font-bold">{match ? `Código ${match.product.code}` : `Variante #${line.productId}`}</p>
                  {details ? <p className="text-xs text-pw-muted">{details}</p> : null}
                  {line.forSelection ? <p className="text-xs font-semibold text-pw-muted">Para selección</p> : null}
                </div>
                <span className="shrink-0 rounded-md bg-pw-canvas px-2 py-1 text-xs font-bold tabular-nums" aria-label={`${line.quantity} ${line.quantity === 1 ? "unidad" : "unidades"}`}>×{line.quantity}</span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
