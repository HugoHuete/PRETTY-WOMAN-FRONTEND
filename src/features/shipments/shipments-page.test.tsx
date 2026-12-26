import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { ShipmentsPage } from "./shipments-page";

const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  getShipments: vi.fn(),
  getSale: vi.fn(),
  getSaleProductCatalog: vi.fn(),
  updateSaleDelivery: vi.fn().mockResolvedValue(undefined),
  setAction: vi.fn(),
  setHeading: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock("../auth/auth-provider", () => ({
  useAuth: () => ({ request: mocks.request, session: { user: { roles: ["Employee"] } } }),
}));
vi.mock("../../shared/layout/page-actions-context", () => ({
  usePageActions: () => ({ setAction: mocks.setAction, setHeading: mocks.setHeading }),
}));
vi.mock("../../shared/ui/toast-context", () => ({ useToast: () => ({ showToast: mocks.showToast }) }));
vi.mock("./shipments-api", () => ({
  getShipments: mocks.getShipments,
  getShipmentAgencies: vi.fn().mockResolvedValue([]),
}));
vi.mock("../sales/sales-api", () => ({
  getSale: mocks.getSale,
  getSaleProductCatalog: mocks.getSaleProductCatalog,
  getSaleMunicipalities: vi.fn().mockResolvedValue([]),
  updateSaleDelivery: mocks.updateSaleDelivery,
}));

it("permite reprogramar un envío pendiente desde Envíos y actualiza el filtro de fecha", async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };

  const shipment = {
    id: 4, saleId: 1, code: "ENV-4", createdAt: "2026-12-16T18:00:00Z", deliveryDate: "2026-12-17",
    deliveryStatusId: 1, deliveryAgencyId: 2, municipalityId: 1, clientId: null,
    shippingChargedToClient: 50, amountToCollect: 0,
  };
  mocks.getShipments.mockImplementation(async (_request, filters) => ({
    items: [{ ...shipment, deliveryDate: filters.date }],
    totalCount: 1, totalPages: 1, page: 1,
  }));
  mocks.getSale.mockResolvedValue({
    id: 1, saleStatusId: 3, total: 500, deliveries: [shipment], paymentMovements: [], selectionHolds: [], productVariants: [],
  });

  render(<MemoryRouter initialEntries={["/shipments?date=2026-12-17"]}><ShipmentsPage /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: "Editar envío" }));
  const editor = within(screen.getByRole("dialog", { name: "Editar envío" }));
  const date = editor.getByLabelText("Fecha del envío");
  expect(date).toHaveValue("17/12/2026");
  fireEvent.change(date, { target: { value: "18/12/2026" } });
  fireEvent.blur(date);
  fireEvent.click(editor.getByRole("button", { name: "Guardar cambios" }));

  await waitFor(() => expect(mocks.updateSaleDelivery).toHaveBeenCalledWith(mocks.request, 1, 4, { deliveryDate: "2026-12-18" }));
  await waitFor(() => expect(mocks.getShipments).toHaveBeenLastCalledWith(mocks.request, expect.objectContaining({ date: "2026-12-18" })));
  expect(screen.queryByRole("dialog", { name: "Editar envío" })).not.toBeInTheDocument();
});

it("muestra las prendas de la venta y las que siguen en selección", async () => {
  const shipment = { id: 5, saleId: 2, code: "ENV-5", createdAt: "2026-12-16T18:00:00Z", deliveryStatusId: 1 };
  mocks.getShipments.mockResolvedValue({ items: [shipment], totalCount: 1, totalPages: 1, page: 1 });
  mocks.getSale.mockResolvedValue({
    id: 2, total: 500, deliveries: [], paymentMovements: [],
    productVariants: [{ id: 1, productId: 11, quantity: 2 }],
    selectionHolds: [
      { id: 2, productId: 12, quantity: 1, productHoldStatusId: 4 },
      { id: 3, productId: 13, quantity: 1, productHoldStatusId: 3 },
    ],
  });
  mocks.getSaleProductCatalog.mockResolvedValue([
    { code: 7938, presentations: [{ name: "Blanco", sizes: [{ id: 11, sizeName: "S" }, { id: 12, sizeName: "M" }] }] },
  ]);

  render(<MemoryRouter initialEntries={["/shipments?date=2026-12-17"]}><ShipmentsPage /></MemoryRouter>);
  const products = within(await screen.findByRole("region", { name: "Prendas del envío" }));
  expect(await products.findByText("Blanco · S")).toBeVisible();
  expect(products.getByText("×2")).toBeVisible();
  expect(products.getByText("Blanco · M")).toBeVisible();
  expect(products.getByText("Para selección")).toBeVisible();
  expect(mocks.getSaleProductCatalog).toHaveBeenCalledWith(mocks.request, [11, 12]);
});
