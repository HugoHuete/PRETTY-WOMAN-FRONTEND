import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { SaleDetailProducts } from "./sale-detail-products";
import type { ProductDTO } from "../products/product-types";
import type { SaleVariantOption } from "./sale-product-types";
import type { SaleDetail } from "./sales-types";

vi.mock("../auth/auth-provider", () => ({
  useAuth: () => ({ request: vi.fn(), session: { user: { roles: ["Employee"] } } }),
}));
const product = {
  id: 1, name: "Pantalón", code: 7640,
  presentations: [{ id: 10, name: "Jeans", sizes: [{ id: 1, sizeName: "S", salePrice: 990, availableQuantity: 2 }] }],
} as ProductDTO;
vi.mock("./sale-product-picker", () => ({
  SaleProductPicker: ({ onAdd }: { onAdd: (option: SaleVariantOption) => void }) => <button type="button" onClick={() => onAdd({
    product, variant: product.presentations[0].sizes[0], presentationId: 10, imageUrl: null, presentationName: "Jeans", presentationVariants: product.presentations[0].sizes,
  })}>Agregar prenda</button>,
}));

it("pasa parte de una línea guardada a selección con el rol Vendedor", async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  const sale = {
    saleChannelId: 2, saleStatusId: 3,
    deliveries: [{ deliveryStatusId: 3 }, { deliveryStatusId: 1 }],
    productVariants: [{ id: 11, productId: 1, quantity: 3, originalUnitPrice: 500, discountAmount: 0, discountSourceId: 1 }],
  } as SaleDetail;
  const onMoveToSelection = vi.fn().mockResolvedValue(true);

  render(<SaleDetailProducts sale={sale} products={[]} isAdmin={false} busy={false}
    onSave={vi.fn()} onMoveToSelection={onMoveToSelection} mutationError={null} />);
  fireEvent.click(screen.getByRole("button", { name: "Pasar a selección" }));
  const dialog = within(screen.getByRole("dialog", { name: "Pasar a selección" }));
  fireEvent.change(dialog.getByRole("spinbutton", { name: "Cantidad para selección" }), { target: { value: "2" } });
  fireEvent.click(dialog.getByRole("button", { name: "Pasar a selección" }));

  await waitFor(() => expect(onMoveToSelection).toHaveBeenCalledWith(11, 2, 3));
  expect(screen.queryByRole("dialog", { name: "Pasar a selección" })).not.toBeInTheDocument();
});

it("guarda una prenda nueva directamente en selección desde la edición de la venta", async () => {
  const sale = {
    saleChannelId: 2, saleStatusId: 3, deliveries: [], productVariants: [],
    selectionVersion: "selection-v1",
    selectionHolds: [{ productId: 1, quantity: 1, productHoldStatusId: 1 }],
  } as unknown as SaleDetail;
  const onSave = vi.fn().mockResolvedValue(true);

  render(<SaleDetailProducts sale={sale} products={[]} isAdmin={false} busy={false}
    onSave={onSave} onMoveToSelection={vi.fn()} mutationError={null} />);
  fireEvent.click(screen.getByRole("button", { name: "Agregar prenda" }));
  const forSelection = screen.getByRole("button", { name: "Para selección" });
  expect(forSelection).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(forSelection);
  expect(forSelection).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

  await waitFor(() => expect(onSave).toHaveBeenCalledWith({
    productVariants: [],
    selectionTargets: [{ productId: 1, quantity: 2 }],
    selectionVersion: "selection-v1",
  }));
});
