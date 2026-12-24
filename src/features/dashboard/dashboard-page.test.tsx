import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DashboardPage } from './dashboard-page';

const auth = vi.hoisted(() => ({ request: vi.fn(), roles: ['Admin'] as string[] }));
vi.mock('../auth/auth-provider', () => ({ useAuth: () => ({ request: auth.request, session: { user: { roles: auth.roles } } }) }));

const summary = {
  salesNio: 1234.5,
  grossProfitNio: 600,
  salesCount: 3,
  shipmentCount: 2,
  salesByChannel: [{ name: 'InStoreSale', count: 2, amountNio: 617.25 }],
  shipmentsByAgency: [{ name: 'Yaqui', count: 2 }],
  month: null,
};

function mockReports({ failPeriodOnce = false } = {}) {
  auth.request.mockImplementation(async (path: string) => {
    if (path.endsWith('/current-balance')) return Response.json({ balanceNio: 2450 });
    if (failPeriodOnce && path.includes('/dashboard/period?')) {
      failPeriodOnce = false;
      return new Response('', { status: 500 });
    }
    if (path.includes('/export?')) return new Response('excel');
    return Response.json({
      ...summary,
      month: path.includes('monthly=true') ? {
        expensesNio: 200,
        expensesByCategory: [{ name: 'Publicidad', amountNio: 50 }, { name: 'Renta', amountNio: 150 }],
        exchanges: 2,
        returns: 1,
        failedShipments: 1,
      } : null,
    });
  });
}

afterEach(() => {
  auth.request.mockReset();
  auth.roles = ['Admin'];
  vi.restoreAllMocks();
});

describe('Resumen', () => {
  it('abre en el día actual y permite consultar otro día', async () => {
    mockReports();
    render(<DashboardPage />);
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Managua', dateStyle: 'short' }).format(new Date());
    expect(await screen.findByText('C$ 1,234.50')).toBeVisible();
    expect(screen.getByText('Tienda física')).toBeVisible();
    expect(screen.getByText('C$ 617.25')).toBeVisible();
    expect(screen.getByText(/2 ventas · 50\s*% del total/)).toBeVisible();
    expect(screen.getByText('Yaqui')).toBeVisible();
    expect(await screen.findByText('C$ 2,450.00')).toBeVisible();
    expect(screen.queryByText('Utilidad neta')).not.toBeInTheDocument();
    expect(screen.queryByText('Cambios completados')).not.toBeInTheDocument();
    expect(auth.request).toHaveBeenCalledWith(`/api/v1/dashboard/period?date=${today}&monthly=false`);
    fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2025-02-03' } });
    await waitFor(() => expect(auth.request).toHaveBeenCalledWith('/api/v1/dashboard/period?date=2025-02-03&monthly=false'));
  });

  it('muestra costos y postventa al consultar un mes', async () => {
    mockReports();
    render(<DashboardPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Por mes' }));
    fireEvent.change(screen.getByLabelText('Mes'), { target: { value: '2024-02' } });
    await waitFor(() => expect(auth.request).toHaveBeenCalledWith('/api/v1/dashboard/period?date=2024-02-01&monthly=true'));
    expect(await screen.findByText('Publicidad')).toBeVisible();
    expect(screen.getByText('Utilidad neta').nextElementSibling).toHaveTextContent('C$ 400.00');
    expect(screen.getByText('Costos y gastos totales').nextElementSibling).toHaveTextContent('C$ 200.00');
    const categories = screen.getByRole('heading', { name: 'Costos y gastos por categoría' }).closest('section')!;
    expect(within(categories).getByText(/25\s*% del total/)).toBeVisible();
    expect(within(categories).queryByText('Total')).not.toBeInTheDocument();
    expect(screen.getByText('C$ 2,450.00')).toBeVisible();
    expect(auth.request.mock.calls.filter(([path]) => path.endsWith('/current-balance'))).toHaveLength(1);
    expect(screen.getByText('Cambios completados')).toBeVisible();
    expect(screen.getByText('Devoluciones recibidas')).toBeVisible();
    expect(screen.getByText('Envíos fallidos')).toBeVisible();
  });

  it('descarga el Excel por el rango elegido sin cargar el histórico en pantalla', async () => {
    mockReports();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    render(<DashboardPage />);
    fireEvent.click(screen.getByText('Exportar resumen financiero'));
    fireEvent.change(screen.getByLabelText('Año de inicio'), { target: { value: '2023' } });
    fireEvent.change(screen.getByLabelText('Año de fin'), { target: { value: '2024' } });
    fireEvent.click(screen.getByRole('button', { name: 'Descargar Excel' }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(auth.request).toHaveBeenCalledWith('/api/v1/finances/monthly-summary/export?fromYear=2023&toYear=2024');
    expect(auth.request.mock.calls.some(([path]) => String(path).includes('/monthly-summary?'))).toBe(false);
  });

  it('rechaza un rango de años invertido', async () => {
    mockReports();
    render(<DashboardPage />);
    fireEvent.click(screen.getByText('Exportar resumen financiero'));
    fireEvent.change(screen.getByLabelText('Año de inicio'), { target: { value: '2025' } });
    fireEvent.change(screen.getByLabelText('Año de fin'), { target: { value: '2024' } });
    fireEvent.click(screen.getByRole('button', { name: 'Descargar Excel' }));
    expect(await screen.findByText('El año de inicio debe ser anterior o igual al año de fin.')).toBeVisible();
    expect(auth.request.mock.calls.some(([path]) => String(path).includes('/export?'))).toBe(false);
  });

  it('no consulta información financiera para empleados', () => {
    auth.roles = ['Employee'];
    render(<DashboardPage />);
    expect(auth.request).not.toHaveBeenCalled();
  });

  it('permite reintentar una consulta fallida', async () => {
    mockReports({ failPeriodOnce: true });
    render(<DashboardPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('C$ 1,234.50')).toBeVisible();
  });
});
