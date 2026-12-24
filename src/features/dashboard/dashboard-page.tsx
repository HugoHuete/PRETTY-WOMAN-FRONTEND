import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/auth-provider';
import { EmptyState, ErrorState, LoadingState } from '../../shared/ui/screen-state';

type CountRow = { name: string; count: number };
type PeriodSummary = {
  salesNio: number;
  grossProfitNio: number;
  salesCount: number;
  shipmentCount: number;
  salesByChannel: (CountRow & { amountNio?: number })[];
  shipmentsByAgency: CountRow[];
  month: {
    expensesNio: number;
    expensesByCategory: { name: string; amountNio: number }[];
    exchanges: number;
    returns: number;
    failedShipments: number;
  } | null;
};

const count = new Intl.NumberFormat('es-NI');
const percent = new Intl.NumberFormat('es-NI', { style: 'percent', maximumFractionDigits: 1 });
const decimal = new Intl.NumberFormat('es-NI', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = (value: number) => `C$ ${decimal.format(value)}`;
const fieldClass = 'min-h-11 min-w-0 rounded-lg border border-pw-line bg-pw-surface px-3 text-sm text-pw-ink focus-visible:outline-2 focus-visible:outline-pw-brand-deep';
const buttonClass = 'min-h-11 rounded-lg border border-pw-line px-4 text-sm font-bold focus-visible:outline-2 focus-visible:outline-pw-brand-deep';

function HistoricalExport({ year }: { year: string }) {
  const { request } = useAuth();
  const [fromYear, setFromYear] = useState(year);
  const [toYear, setToYear] = useState(year);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);

  async function exportSummary(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (![fromYear, toYear].every((year) => /^\d{4}$/.test(year) && Number(year) > 0)) {
      setError('Ingresa años válidos de cuatro dígitos.');
      return;
    }
    if (Number(fromYear) > Number(toYear)) {
      setError('El año de inicio debe ser anterior o igual al año de fin.');
      return;
    }
    const exportRange = { fromYear, toYear };
    const exportQuery = new URLSearchParams(exportRange).toString();
    setExporting(true);
    setError('');
    try {
      const response = await request(`/api/v1/finances/monthly-summary/export?${exportQuery}`);
      if (!response.ok) throw new Error();
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `resumen-financiero-${exportRange.fromYear}-${exportRange.toYear}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError('No se pudo descargar el Excel. Intenta nuevamente.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <details className="rounded-xl border border-pw-line bg-pw-surface">
      <summary className="cursor-pointer rounded-xl px-4 py-3.5 text-base font-bold focus-visible:outline-2 focus-visible:outline-pw-brand-deep sm:px-5">
        Exportar resumen financiero
      </summary>
      <form onSubmit={exportSummary} className="grid grid-cols-2 items-end gap-3 border-t border-pw-line p-4 sm:flex sm:flex-wrap sm:px-5">
        <label className="grid min-w-0 gap-1 text-sm font-semibold">Año de inicio
          <input className={`${fieldClass} w-full sm:w-28`} inputMode="numeric" maxLength={4} value={fromYear} onChange={(event) => setFromYear(event.target.value)} />
        </label>
        <label className="grid min-w-0 gap-1 text-sm font-semibold">Año de fin
          <input className={`${fieldClass} w-full sm:w-28`} inputMode="numeric" maxLength={4} value={toYear} onChange={(event) => setToYear(event.target.value)} />
        </label>
        <button className={`${buttonClass} col-span-2 bg-pw-brand-soft text-pw-brand-deep hover:border-pw-brand-deep disabled:opacity-60`} disabled={exporting}>
          {exporting ? 'Preparando Excel…' : 'Descargar Excel'}
        </button>
        {error && <p className="col-span-2 w-full text-sm text-pw-ink" role="alert">{error}</p>}
      </form>
    </details>
  );
}

function Breakdown({ heading, rows, empty }: { heading: string; rows: { name: string; value: string; detail?: string; share?: number }[]; empty: string }) {
  return (
    <section className="min-w-0 self-start rounded-xl border border-pw-line bg-pw-surface px-4 sm:px-5">
      <h3 className="border-b border-pw-line py-3.5 text-base font-bold">{heading}</h3>
      {rows.length ? (
        <dl className="divide-y divide-pw-line">
          {rows.map(({ name, value, detail, share }, index) => (
            <div key={`${name}-${index}`} className="flex items-baseline justify-between gap-3 py-3 text-sm">
              <dt className="min-w-0 flex-1 break-words">{name}
                {share !== undefined && share > 0 && (
                  <span aria-hidden="true" className="mt-2 block h-1 max-w-36 overflow-hidden rounded-full bg-pw-canvas">
                    <span className="block h-full rounded-full bg-pw-brand" style={{ width: `${Math.min(share, 1) * 100}%` }} />
                  </span>
                )}
              </dt>
              <dd className="shrink-0 text-right tabular-nums">
                <span className="font-semibold">{value}</span>
                {detail && <span className="block text-xs text-pw-muted">{detail}</span>}
              </dd>
            </div>
          ))}
        </dl>
      ) : <p className="py-4 text-sm text-pw-muted">{empty}</p>}
    </section>
  );
}

function PeriodReport({ summary }: { summary: PeriodSummary }) {
  const { month } = summary;
  const metrics = [
    ['Monto vendido', money(summary.salesNio)],
    ['Ganancia bruta', money(summary.grossProfitNio)],
    ...(month ? [
      ['Costos y gastos totales', money(month.expensesNio)],
      ['Utilidad neta', money(summary.grossProfitNio - month.expensesNio)],
    ] : []),
  ];
  const activity = [['Ventas totales', summary.salesCount], ['Envíos totales', summary.shipmentCount]] as const;

  return (
    <>
      <div className="overflow-hidden rounded-xl border border-pw-line bg-pw-surface">
        <dl className={`grid grid-cols-2 gap-px bg-pw-line ${month ? 'lg:grid-cols-4' : ''}`}>
          {metrics.map(([label, value]) => {
            const primary = label === (month ? 'Utilidad neta' : 'Monto vendido');
            return (
              <div key={label} className={`min-w-0 p-3.5 sm:p-5 ${primary ? 'bg-pw-brand-soft' : 'bg-pw-surface'}`}>
                <dt className="text-sm font-medium text-pw-muted">{label}</dt>
                <dd className={`mt-1 break-words text-lg font-extrabold tracking-tight tabular-nums sm:text-2xl ${primary ? 'text-pw-brand-deep' : ''}`}>{value}</dd>
              </div>
            );
          })}
        </dl>
        <dl className="grid grid-cols-2 divide-x divide-pw-line border-t border-pw-line">
          {activity.map(([label, total]) => (
            <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 px-3.5 py-2.5 sm:px-5">
              <dt className="text-sm text-pw-muted">{label}</dt>
              <dd className="font-bold tabular-nums">{count.format(total)}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <Breakdown heading="Ventas por canal" empty="Sin ventas en este período." rows={summary.salesByChannel.map(({ name, count: total, amountNio }) => {
          const sales = `${count.format(total)} ${total === 1 ? 'venta' : 'ventas'}`;
          const label = name === 'InStoreSale' ? 'Tienda física' : name;
          if (amountNio === undefined) return { name: label, value: sales };
          const share = summary.salesNio === 0 ? 0 : amountNio / summary.salesNio;
          return { name: label, value: money(amountNio), share, detail: `${sales} · ${percent.format(share)} del total` };
        })} />
        <Breakdown heading="Envíos por agencia" empty="Sin envíos en este período." rows={summary.shipmentsByAgency.map(({ name, count: total }) => ({ name, value: count.format(total) }))} />
      </div>
      {month && (
        <div className="grid gap-3 md:grid-cols-2">
          <Breakdown heading="Costos y gastos por categoría" empty="Sin costos ni gastos en este mes." rows={
            month.expensesByCategory.map(({ name, amountNio }) => {
              const share = month.expensesNio === 0 ? undefined : amountNio / month.expensesNio;
              return {
                name,
                value: money(amountNio),
                share,
                detail: share === undefined ? undefined : `${percent.format(share)} del total`,
              };
            })
          } />
          <Breakdown heading="Postventa y entregas" empty="" rows={[
            { name: 'Cambios completados', value: count.format(month.exchanges) },
            { name: 'Devoluciones recibidas', value: count.format(month.returns) },
            { name: 'Envíos fallidos', value: count.format(month.failedShipments) },
          ]} />
        </div>
      )}
    </>
  );
}

function AvailableBalance() {
  const { request } = useAuth();
  const [balance, setBalance] = useState<number | null>();
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    void request('/api/v1/finances/current-balance').then(async (response) => {
      if (!response.ok) throw new Error();
      const { balanceNio } = await response.json() as { balanceNio: number };
      if (!Number.isFinite(balanceNio)) throw new Error();
      if (active) setBalance(balanceNio);
    }).catch(() => {
      if (active) setBalance(null);
    });
    return () => { active = false; };
  }, [request, retry]);

  return (
    <aside aria-label="Saldo financiero disponible" className="sticky top-0 z-10 flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl border border-pw-line bg-pw-surface px-4 py-2 sm:px-5">
      <span className="text-sm font-medium text-pw-muted">Saldo financiero disponible</span>
      {balance === null ? (
        <button type="button" className={`${buttonClass} text-pw-brand-deep`} onClick={() => {
          setBalance(undefined);
          setRetry((attempt) => attempt + 1);
        }}>Reintentar saldo</button>
      ) : (
        <span role="status" className="text-base font-extrabold tabular-nums">{balance === undefined ? 'Consultando saldo…' : money(balance)}</span>
      )}
    </aside>
  );
}

function FinancialOverview() {
  const { request } = useAuth();
  const [today] = useState(() => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Managua', dateStyle: 'short' }).format(new Date()));
  const [view, setView] = useState<'day' | 'month'>('day');
  const [day, setDay] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [retry, setRetry] = useState(0);
  const monthly = view === 'month';
  const date = monthly ? `${month}-01` : day;
  const query = new URLSearchParams({ date, monthly: String(monthly) }).toString();
  const [result, setResult] = useState<{ query: string; retry: number; summary?: PeriodSummary }>();

  useEffect(() => {
    let active = true;
    void request(`/api/v1/dashboard/period?${query}`).then(async (response) => {
      if (!response.ok) throw new Error();
      const summary = await response.json() as PeriodSummary;
      if (active) setResult({ query, retry, summary });
    }).catch(() => {
      if (active) setResult({ query, retry });
    });
    return () => { active = false; };
  }, [request, query, retry]);

  const current = result?.query === query && result.retry === retry ? result : undefined;

  return (
    <div className="space-y-5 text-pw-ink">
      <AvailableBalance />
      <section aria-label="Resumen del período" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div role="group" aria-label="Vista del resumen" className="inline-flex rounded-lg border border-pw-line bg-pw-surface p-0.5">
            {([['day', 'Por día'], ['month', 'Por mes']] as const).map(([id, label]) => (
              <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}
                className={`min-h-11 rounded-md px-4 text-sm font-bold focus-visible:outline-2 focus-visible:outline-pw-brand-deep ${view === id ? 'bg-pw-brand-soft text-pw-brand-deep' : 'text-pw-muted hover:bg-pw-canvas'}`}>
                {label}
              </button>
            ))}
          </div>
          <label className="grid w-full gap-1 text-sm font-semibold sm:w-auto">
            {monthly ? 'Mes' : 'Fecha'}
            <input key={view} className={fieldClass} type={monthly ? 'month' : 'date'} value={monthly ? month : day}
              max={monthly ? '9999-11' : '9999-12-30'}
              onChange={(event) => {
                const value = event.target.value;
                if (value && event.target.validity.valid) (monthly ? setMonth : setDay)(value);
              }} />
          </label>
        </div>
        {!current ? <LoadingState /> : current.summary ? <PeriodReport summary={current.summary} /> :
          <ErrorState title="No se pudo cargar el resumen" onRetry={() => setRetry((value) => value + 1)} />}
      </section>
      <HistoricalExport year={today.slice(0, 4)} />
    </div>
  );
}

export function DashboardPage() {
  const { session } = useAuth();
  if (!session?.user.roles.includes('Admin')) return <EmptyState title="Tu resumen estará aquí" description="Pronto podrás consultar la información de la operación." />;
  return <FinancialOverview />;
}
