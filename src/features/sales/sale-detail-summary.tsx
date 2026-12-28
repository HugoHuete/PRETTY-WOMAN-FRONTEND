import { useExchangeRate } from "../../shared/finance/exchange-rate-provider";
import { type SaleDetail, type SalePaymentMovement } from "./sales-types";

const money = new Intl.NumberFormat("es-NI", { style: "currency", currency: "NIO" });
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", currencyDisplay: "symbol" });
function signedAmount(movement: SalePaymentMovement, amount: number) { return movement.movementDirectionId === 2 ? -amount : amount; }

export function SaleDetailSummary({ sale }: { sale: SaleDetail }) {
  const { storeRate } = useExchangeRate();
  const shipping = sale.totalShippingChargedToClient ?? sale.deliveries
    .filter((delivery) => delivery.deliveryStatusId !== 3)
    .reduce((total, delivery) => total + delivery.shippingChargedToClient, 0);
  const productPaid = sale.paymentMovements.reduce((total, movement) => total + signedAmount(movement, movement.productAmount), 0);
  const shippingPaid = sale.paymentMovements.reduce((total, movement) => total + signedAmount(movement, movement.shippingAmount), 0);
  const paid = productPaid + shippingPaid;
  const total = sale.total + shipping;
  const balance = Math.max(0, total - paid);
  const refundDue = Math.max(0, paid - total);
  const label = refundDue > 0 ? "Por devolver" : balance > 0 ? "Por pagar" : "Pagada";
  const pendingAmount = refundDue > 0 ? refundDue : balance;
  const amounts = (amount: number, color = "text-pw-ink") => (
    <dd className={`flex min-w-0 flex-wrap items-baseline justify-end gap-x-2 text-right font-extrabold tabular-nums ${color}`}>
      <span className="whitespace-nowrap">{money.format(amount)}</span>
      {storeRate && storeRate > 0 ? <span className="whitespace-nowrap text-sm font-semibold text-pw-muted">US{usd.format(amount / storeRate)}</span> : null}
    </dd>
  );
  return (
    <section className="overflow-hidden rounded-xl border border-pw-line bg-pw-surface" aria-labelledby="sale-summary-title">
      <h2 id="sale-summary-title" className="px-4 pt-4 text-base font-extrabold sm:px-5">Resumen de la venta</h2>
      <dl className="text-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-4 py-3.5 text-xl sm:px-5">
          <dt className="text-sm font-semibold">Total</dt>
          {amounts(total)}
        </div>
        <div className="space-y-2 border-t border-pw-line px-4 py-3.5 sm:px-5">
          <div className="flex justify-between gap-3">
            <dt className="text-pw-muted">Subtotal</dt>
            <dd className="font-semibold tabular-nums">{money.format(sale.subtotal)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-pw-muted">Descuento</dt>
            <dd className="font-semibold tabular-nums">− {money.format(sale.totalDiscount)}</dd>
          </div>
          {sale.deliveries.length > 0 && (
            <div className="flex justify-between gap-3">
              <dt className="text-pw-muted">Envío cobrado</dt>
              <dd className="font-semibold tabular-nums">{money.format(shipping)}</dd>
            </div>
          )}
          <div className="flex justify-between gap-3">
            <dt className="text-pw-muted">Aplicado</dt>
            <dd className="font-semibold tabular-nums">{money.format(paid)}</dd>
          </div>
        </div>
        <div className={`flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-t border-pw-line px-4 py-3 text-base sm:px-5 ${pendingAmount > 0 ? "bg-pw-brand-soft" : "bg-pw-canvas"}`}>
          <dt className="font-bold">{label}</dt>
          {amounts(pendingAmount)}
        </div>
      </dl>
    </section>
  );
}
