import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { PageActionsProvider, usePageActions } from "../../shared/layout/page-actions-context";
import { ToastProvider } from "../../shared/ui/toast-provider";
import { ProductsPage } from "./products-page";
import { buildProductsPath, type ProductFilters, type ProductImageDTO } from "./product-types";

const auth = vi.hoisted(() => ({ request: vi.fn() }));

vi.mock("../auth/auth-provider", () => ({
  useAuth: () => ({ request: auth.request, session: { user: { roles: ["Admin"] } } }),
}));

function jsonResponse(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );
}

function product(overrides: Record<string, unknown> = {}) {
  return {
    id: 42,
    supplierProductCode: "VSAT-CRL",
    code: 1042,
    name: "Vestido satinado",
    subcategoryId: 8,
    subcategoryName: "Vestidos de noche",
    categoryId: 2,
    categoryName: "Vestidos",
    primaryImageUrl: null,
    presentations: [
      {
        id: 7,
        name: "Coral",
        sortOrder: 0,
        primaryImageUrl: null,
        sizes: [
          {
            id: 70,
            sizeId: 3,
            sizeName: "M",
            sizeGroupId: 1,
            sizeGroupName: "Ropa",
            quantity: 5,
            receivedQuantity: 5,
            availableQuantity: 3,
            reservedQuantity: 1,
            unavailableQuantity: 1,
            salePrice: 1250,
            unitCostNio: 520,
            discountedSalePrice: null,
            discountCampaignId: null,
            discountCampaignName: null,
          },
        ],
      },
    ],
    ...overrides,
  };
}

function inventoryHistoryResponse(movements: unknown[], item = product()) {
  return jsonResponse({ movements, presentations: item.presentations });
}

const presentationPrimaryImage = (): ProductImageDTO => ({
  id: 42,
  thumbnailUrl: "/images/coral-thumb.webp",
  webUrl: "/images/coral.webp",
  productPresentationId: 7,
  isPrimary: true,
  sortOrder: 0,
});
const presentationSecondaryImage = (): ProductImageDTO => ({
  id: 43,
  thumbnailUrl: "/images/coral-2-thumb.webp",
  webUrl: "/images/coral-2.webp",
  productPresentationId: 7,
  isPrimary: false,
  sortOrder: 1,
});
function paginated(items = [product()]) {
  return {
    items,
    page: 1,
    pageSize: 40,
    totalCount: items.length,
    totalPages: 1,
    hasPreviousPage: false,
    hasNextPage: false,
  };
}

function ProductsHeaderActions() {
  return <header>{usePageActions().action}</header>;
}

function renderProducts() {
  return render(
    <MemoryRouter>
      <PageActionsProvider>
        <ToastProvider>
          <ProductsHeaderActions />
          <ProductsPage />
        </ToastProvider>
      </PageActionsProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});

afterEach(() => {
  auth.request.mockReset();
  vi.restoreAllMocks();
});

describe("buildProductsPath", () => {
  it("preserves the unpublished value in the API query", () => {
    const path = buildProductsPath({
      page: 1, pageSize: 40, availability: "", code: "", categoryId: "",
      subcategoryId: "", sizeId: "", isPublishedInCatalog: "false",
    });

    expect(path).toBe("/api/v1/products?page=1&pageSize=40&isPublishedInCatalog=false");
  });

  it("serializes filters while keeping presentations inside each product", () => {
    const filters: ProductFilters = {
      page: 2,
      pageSize: 20,
      code: "1042",
      categoryId: "2",
      subcategoryId: "8",
      sizeId: "3",
      availability: "1",
    };

    expect(buildProductsPath(filters)).toBe(
      "/api/v1/products?page=2&pageSize=20&availability=1&code=1042&categoryId=2&subcategoryId=8&sizeId=3",
    );
  });
});

describe("ProductsPage", () => {
  it("revisa y copia un enlace con las presentaciones elegidas aunque cambie el filtro", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?")) {
        return jsonResponse(paginated(path.includes("code=9999") ? [] : [
          product({ isPublishedInCatalog: true }),
        ]));
      }
      return jsonResponse([]);
    });
    renderProducts();
    const toggle = within(screen.getByRole("banner")).getByRole("button", { name: "Seleccionar para compartir" });
    expect(screen.queryByRole("region", { name: "Selección para compartir" })).not.toBeInTheDocument();
    await user.click(toggle);
    await user.click(await screen.findByRole("checkbox", { name: "Seleccionar 1042 · Coral" }));
    await user.click(toggle);
    expect(screen.queryByRole("region", { name: "Selección para compartir" })).not.toBeInTheDocument();
    await user.click(toggle);
    expect(screen.getByRole("checkbox", { name: "Seleccionar 1042 · Coral" })).toBeChecked();
    await user.type(screen.getByRole("searchbox", { name: "Código" }), "9999");
    await screen.findByText("No hay productos que coincidan");
    await user.click(screen.getByRole("button", { name: "Revisar selección" }));
    const review = screen.getByRole("dialog", { name: "Revisar selección" });
    expect(within(review).getByText("1042 · Coral")).toBeVisible();
    await user.click(within(review).getByRole("button", { name: "Copiar enlace" }));
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/\/recomendaciones\?presentaciones=7$/));
    await user.click(within(review).getByRole("button", { name: "Quitar 1042 · Coral" }));
    expect(within(review).queryByRole("button", { name: "Copiar enlace" })).not.toBeInTheDocument();
  });

  it("combina varios colores y permite limpiar la selección", async () => {
    const user = userEvent.setup();
    auth.request.mockImplementation((path: string) => {
      if (path === "/api/v1/products/colors") return jsonResponse([
        { id: 1, name: "Marfil", hexCode: "#FFFFF0" },
        { id: 7, name: "Azul marino", hexCode: "#101C34" },
      ]);
      return jsonResponse(path.startsWith("/api/v1/products?") ? paginated() : []);
    });
    renderProducts();

    await user.click(screen.getByRole("button", { name: "Colores: Todos" }));
    await user.click(await screen.findByRole("checkbox", { name: "Marfil" }));
    await user.click(screen.getByRole("checkbox", { name: "Azul marino" }));
    await waitFor(() => expect(auth.request).toHaveBeenLastCalledWith(
      "/api/v1/products?page=1&pageSize=40&availability=1&colorIds=1&colorIds=7&codeDescending=true"));
    expect(screen.getByRole("checkbox", { name: "Marfil" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Azul marino" })).toBeChecked();

    await user.click(screen.getByRole("button", { name: "Limpiar colores" }));
    expect(screen.getByRole("button", { name: "Colores: Todos" })).toHaveFocus();
    await waitFor(() => expect(auth.request).toHaveBeenLastCalledWith(
      "/api/v1/products?page=1&pageSize=40&availability=1&codeDescending=true"));
  });

  it("conserva el foco del orden durante la carga", async () => {
    let resolveSorted: (response: Response) => void = () => {};
    auth.request.mockImplementation((path: string) => {
      if (path.includes("codeDescending=false")) return new Promise<Response>((resolve) => { resolveSorted = resolve; });
      if (path.startsWith("/api/v1/products?")) return jsonResponse(paginated());
      if (["/api/v1/categories", "/api/v1/sizes", "/api/v1/subcategories"].includes(path)) return jsonResponse([]);
      throw new Error("Unexpected request: " + path);
    });
    renderProducts();
    const user = userEvent.setup();
    const order = await screen.findByRole("button", { name: "Ordenar código" });
    await user.click(order);
    within(screen.getByRole("listbox", { name: "Ordenar código" })).getByRole("option", { name: "Menor a mayor" }).focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(auth.request).toHaveBeenCalledWith("/api/v1/products?page=1&pageSize=40&availability=1&codeDescending=false"));
    expect(order).toHaveFocus();
    resolveSorted(await jsonResponse(paginated()));
    await waitFor(() => expect(order).toHaveFocus());
  });

  it("cambia el orden de codigo y conserva los filtros", async () => {
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?")) return jsonResponse(paginated());
      if (["/api/v1/categories", "/api/v1/sizes", "/api/v1/subcategories"].includes(path)) return jsonResponse([]);
      throw new Error("Unexpected request: " + path);
    });
    renderProducts();
    const user = userEvent.setup();
    const order = await screen.findByRole("button", { name: "Ordenar código" });
    expect(order).toHaveTextContent("Mayor a menor");
    expect(auth.request).toHaveBeenCalledWith("/api/v1/products?page=1&pageSize=40&availability=1&codeDescending=true");
    await user.click(order);
    await user.click(within(screen.getByRole("listbox", { name: "Ordenar código" })).getByRole("option", { name: "Menor a mayor" }));
    await waitFor(() => expect(auth.request).toHaveBeenCalledWith("/api/v1/products?page=1&pageSize=40&availability=1&codeDescending=false"));
    expect(order).toHaveTextContent("Menor a mayor");
  });

  it("renders a product with presentation count and stock totals", async () => {
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?page=1&pageSize=40")) return jsonResponse(paginated());
      if (path === "/api/v1/categories") return jsonResponse([{ id: 2, name: "Vestidos" }]);
      if (path === "/api/v1/sizes") return jsonResponse([{ id: 3, name: "M" }]);
      if (path === "/api/v1/subcategories") return jsonResponse([{ id: 8, categoryId: 2, name: "Vestidos de noche" }]);
      throw new Error(`Unexpected request: ${path}`);
    });

    renderProducts();

    fireEvent.click(await screen.findByRole("button", { name: "Tabla" }));
    expect(await screen.findByText("1042", { exact: true })).toBeVisible();
    expect(screen.queryByText("1 presentación")).not.toBeInTheDocument();
    expect(screen.getByText("3")).toBeVisible();
    expect(screen.getByRole("button", { name: "Disponibilidad" })).toHaveTextContent("Disponible");
  });

  it("defaults availability filter to available", async () => {
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?page=1&pageSize=40")) return jsonResponse(paginated());
      if (path === "/api/v1/categories") return jsonResponse([]);
      if (path === "/api/v1/sizes") return jsonResponse([]);
      if (path === "/api/v1/subcategories") return jsonResponse([]);
      throw new Error(`Unexpected request: ${path}`);
    });

    renderProducts();

    fireEvent.click(await screen.findByRole("button", { name: "Tabla" }));
    await screen.findByText("1042", { exact: true });
    expect(screen.getByRole("button", { name: "Disponibilidad" })).toHaveTextContent("Disponible");
    expect(auth.request).toHaveBeenCalledWith("/api/v1/products?page=1&pageSize=40&availability=1&codeDescending=true");
  });

  it("keeps the unfiltered availability option after choosing Todos", async () => {
    const user = userEvent.setup();
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?page=1&pageSize=40")) return jsonResponse(paginated());
      if (path === "/api/v1/categories") return jsonResponse([]);
      if (path === "/api/v1/sizes") return jsonResponse([]);
      if (path === "/api/v1/subcategories") return jsonResponse([]);
      throw new Error("Unexpected request: " + path);
    });

    renderProducts();
    fireEvent.click(await screen.findByRole("button", { name: "Tabla" }));
    await screen.findByText("1042", { exact: true });
    await user.click(screen.getByRole("button", { name: "Disponibilidad" }));
    await user.click(screen.getAllByRole("option", { name: "Todos" }).find((option) => option.tagName === "BUTTON")!);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Disponibilidad" })).toHaveTextContent("Todos");
    });
    expect(auth.request).toHaveBeenCalledWith("/api/v1/products?page=1&pageSize=40&codeDescending=true");
  });

  it("shows movement dates as calendar dates", async () => {
    const user = userEvent.setup();
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?page=1&pageSize=40")) return jsonResponse(paginated());
      if (path === "/api/v1/categories") return jsonResponse([]);
      if (path === "/api/v1/sizes") return jsonResponse([]);
      if (path === "/api/v1/subcategories") return jsonResponse([]);
      if (path === "/api/v1/products/42/inventory-movements?includeVariants=true") return inventoryHistoryResponse([
        {
          id: 501,
          productId: 42,
          productVariantId: 70,
          sizeId: 3,
          sizeName: "M",
          variant: "Coral",
          movementDate: "2026-09-12",
          inventoryMovementTypeName: "Recepción de compra",
          fromStockBucketId: 1,
          toStockBucketId: 2,
          fromStockBucketName: "Externo",
          toStockBucketName: "Disponible",
          quantity: 5,
        },
      ], product());
      throw new Error("Unexpected request: " + path);
    });

    renderProducts();
    fireEvent.click(await screen.findByRole("button", { name: "Tabla" }));
    await user.click(await screen.findByRole("button", { name: /Ver variantes de .*Vestido satinado/ }));
    await user.click(screen.getByRole("button", { name: "Ver movimientos de Coral · M" }));

    const dialog = await screen.findByRole("dialog", { name: "Movimientos de inventario" });
    expect(dialog).toHaveTextContent("12/09/2026");
  });

  it("shows supplier code under the product and separates category columns", async () => {
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?page=1&pageSize=40")) return jsonResponse(paginated());
      if (path === "/api/v1/categories") return jsonResponse([]);
      if (path === "/api/v1/sizes") return jsonResponse([]);
      if (path === "/api/v1/subcategories") return jsonResponse([]);
      throw new Error(`Unexpected request: ${path}`);
    });

    renderProducts();

    fireEvent.click(await screen.findByRole("button", { name: "Tabla" }));
    await screen.findByText("1042", { exact: true });
    expect(screen.queryByRole("columnheader", { name: /C.digo/ })).not.toBeInTheDocument();
    expect(screen.getByRole("table", { name: /Productos agrupados/ })).toHaveClass("table-fixed", "min-w-[900px]");
    expect(screen.queryByRole("columnheader", { name: /^Categoría$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: /Subcategor/ })).not.toBeInTheDocument();
    expect(screen.getByRole("cell", { name: /1042.*Vestidos de noche/ })).toBeVisible();
    expect(screen.queryByRole("cell", { name: "Vestidos" })).not.toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "C$520.00" })).toBeVisible();
    expect(screen.getByRole("columnheader", { name: /^Precio$/ })).toBeVisible();
    expect(screen.getByRole("table", { name: "Productos agrupados por producto, con sus presentaciones y disponibilidad." })).toHaveClass("w-full");
    expect(screen.queryByText(/Cada color se gestiona/)).not.toBeInTheDocument();
    const productRow = screen.getAllByRole("row").find((row) => row.textContent?.includes("Vestidos de noche"))!;
    const productCells = productRow.querySelectorAll("td");
    expect(productCells[2]).toHaveTextContent("M");
    expect(productCells[3]).toHaveClass("text-center");
    expect(productCells[4]).toHaveClass("text-center");
    expect(productCells[5]).toHaveClass("text-center");
  });

  it("muestra la cuadrícula por defecto y permite cambiar a tabla", async () => {
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?page=1&pageSize=40")) return jsonResponse(paginated());
      if (path === "/api/v1/categories") return jsonResponse([]);
      if (path === "/api/v1/sizes") return jsonResponse([]);
      if (path === "/api/v1/subcategories") return jsonResponse([]);
      throw new Error(`Unexpected request: ${path}`);
    });

    renderProducts();

    expect(await screen.findByRole("button", { name: /Cuadr/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("region", { name: /Cat.*cuadr/ })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Tabla" }));
    await screen.findByText("1042", { exact: true });
    expect(screen.getByRole("button", { name: "Tabla" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Tabla" }).querySelector("svg")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Cuadr/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("muestra el listado compacto y abre variantes en móvil", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("matchMedia", () => ({
      matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    }));
    try {
      auth.request.mockImplementation((path: string) =>
        jsonResponse(path.startsWith("/api/v1/products?") ? paginated() : []));
      renderProducts();
      await user.click(await screen.findByRole("button", { name: "Tabla" }));

      const listing = screen.getByRole("list", { name: "Listado de productos" });
      expect(screen.queryByRole("table", { name: /Productos agrupados/ })).not.toBeInTheDocument();
      const row = within(listing).getByRole("listitem");
      expect(row).toHaveTextContent("C$1,250.00");
      expect(row).toHaveTextContent("Costo C$520.00");
      expect(row).toHaveTextContent("Tallas: M");
      expect(row).toHaveTextContent("3 disponibles");
      await user.click(within(row).getByRole("button", { name: "Ver variantes de Código 1042 · Coral" }));
      expect(screen.getByRole("dialog", { name: "Variantes de Coral" })).toBeVisible();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("opens the variants dialog from the table without expanding the row", async () => {
    const user = userEvent.setup();
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?page=1&pageSize=40")) return jsonResponse(paginated());
      if (path === "/api/v1/categories") return jsonResponse([]);
      if (path === "/api/v1/sizes") return jsonResponse([]);
      if (path === "/api/v1/subcategories") return jsonResponse([]);
      throw new Error(`Unexpected request: ${path}`);
    });

    renderProducts();
    fireEvent.click(await screen.findByRole("button", { name: "Tabla" }));
    await user.click(await screen.findByRole("button", { name: /Ver variantes de .*Vestido satinado/ }));

    const detail = screen.getByRole("dialog", { name: "Variantes de Coral" });
    const detailTable = within(detail).getByRole("table", { name: "Variantes de Coral" });
    expect(within(detailTable).queryByRole("columnheader", { name: /Presentaci.n/ })).not.toBeInTheDocument();
    expect(within(detailTable).getByRole("rowheader", { name: "M" })).toBeVisible();
    const detailRow = within(detailTable).getAllByRole("row").find(row => row.textContent?.includes("C$520.00"))!;
    expect(within(detailRow).getByText("C$520.00").closest("td")).toHaveClass("text-center");
    expect(within(detailRow).getByRole("button", { name: "Ver movimientos de Coral · M" })).toBeVisible();

  });

  it("loads inventory movements for a selected variant", async () => {
    const user = userEvent.setup();
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?page=1&pageSize=40")) return jsonResponse(paginated());
      if (path === "/api/v1/categories") return jsonResponse([]);
      if (path === "/api/v1/sizes") return jsonResponse([]);
      if (path === "/api/v1/subcategories") return jsonResponse([]);
      if (path === "/api/v1/products/42/inventory-movements?includeVariants=true") return inventoryHistoryResponse([
        {
          id: 501,
          productId: 42,
          productVariantId: 70,
          sizeId: 3,
          sizeName: "M",
          variant: "Coral",
          movementDate: "2026-09-12T10:00:00Z",
          inventoryMovementTypeName: "Recepción de compra",
          fromStockBucketId: 1,
          toStockBucketId: 2,
          fromStockBucketName: "Externo",
          toStockBucketName: "Disponible",
          quantity: 5,
        },
      ], product());
      throw new Error("Unexpected request: " + path);
    });

    renderProducts();
    fireEvent.click(await screen.findByRole("button", { name: "Tabla" }));
    await user.click(await screen.findByRole("button", { name: /Ver variantes de .*Vestido satinado/ }));
    await user.click(screen.getByRole("button", { name: "Ver movimientos de Coral · M" }));

    const dialog = await screen.findByRole("dialog", { name: "Movimientos de inventario" });
    expect(within(dialog).getByRole("heading", { name: "Movimientos de inventario" })).toBeVisible();
    expect(within(dialog).queryByText("Historial de inventario")).not.toBeInTheDocument();
    expect(within(dialog).getByRole("combobox", { name: "Presentación" })).toHaveValue("7");
    expect(within(dialog).getByRole("combobox", { name: "Talla" })).toHaveValue("3");
    expect(dialog).toHaveTextContent("Recepción de compra");
    expect(dialog).not.toHaveTextContent("PurchaseReceived");
    expect(dialog).toHaveTextContent("Externo");
    expect(dialog).toHaveTextContent("Disponible");
    expect(dialog).toHaveTextContent("5");
  });

  it("muestra el error del backend al cargar movimientos", async () => {
    const user = userEvent.setup();
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?page=1&pageSize=40")) return jsonResponse(paginated());
      if (path === "/api/v1/categories") return jsonResponse([]);
      if (path === "/api/v1/sizes") return jsonResponse([]);
      if (path === "/api/v1/subcategories") return jsonResponse([]);
      if (path === "/api/v1/products/42/inventory-movements?includeVariants=true") {
        return jsonResponse({ detail: "No tienes permiso para consultar los movimientos." }, 403);
      }
      throw new Error("Unexpected request: " + path);
    });

    renderProducts();
    fireEvent.click(await screen.findByRole("button", { name: "Tabla" }));
    await user.click(await screen.findByRole("button", { name: /Ver variantes de .*Vestido satinado/ }));
    await user.click(screen.getByRole("button", { name: "Ver movimientos de Coral · M" }));

    const dialog = await screen.findByRole("dialog", { name: "Movimientos de inventario" });
    expect(within(dialog).getByRole("alert")).toHaveTextContent("No tienes permiso para consultar los movimientos.");
  });

  it("keeps successful category and size options when subcategories fail", async () => {
    const user = userEvent.setup();
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?page=1&pageSize=40")) return jsonResponse(paginated());
      if (path === "/api/v1/categories") return jsonResponse([{ id: 2, name: "Vestidos" }]);
      if (path === "/api/v1/sizes") return jsonResponse([{ id: 3, name: "M" }]);
      if (path === "/api/v1/subcategories") return Promise.reject(new Error("Subcategorías no disponibles"));
      throw new Error("Unexpected request: " + path);
    });

    renderProducts();
    fireEvent.click(await screen.findByRole("button", { name: "Tabla" }));
    await screen.findByText("1042", { exact: true });

    await user.click(screen.getByRole("button", { name: "Categoría" }));
    expect(within(screen.getByRole("listbox", { name: "Categoría" })).getByRole("option", { name: "Vestidos" })).toBeVisible();
    await user.click(within(screen.getByRole("listbox", { name: "Categoría" })).getByRole("option", { name: "Vestidos" }));

    await user.click(screen.getByRole("button", { name: "Talla" }));
    expect(within(screen.getByRole("listbox", { name: "Talla" })).getByRole("option", { name: "M" })).toBeVisible();
  });

  it("agrupa por presentación al abrir y permite cambiar a producto", async () => {
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?page=1&pageSize=40")) return jsonResponse(paginated());
      if (["/api/v1/categories", "/api/v1/sizes", "/api/v1/subcategories"].includes(path)) return jsonResponse([]);
      throw new Error("Unexpected request: " + path);
    });
    renderProducts();
    const user = userEvent.setup();
    const group = await screen.findByRole("group", { name: "Agrupar por" });
    expect(within(group).getByRole("button", { name: "Presentación" })).toHaveAttribute("aria-pressed", "true");
    expect(within(screen.getByRole("article", { name: "Código 1042 · Coral" })).getByText("C$1,250.00")).toBeVisible();
    expect(within(screen.getByRole("article", { name: "Código 1042 · Coral" })).queryByText("Coral")).not.toBeInTheDocument();
    const variantsButton = within(screen.getByRole("article", { name: "Código 1042 · Coral" })).getByRole("button", { name: "Ver variantes de Código 1042 · Coral" });
    variantsButton.focus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("dialog", { name: "Variantes de Coral" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Cerrar variantes" }));
    await user.click(within(screen.getByRole("group", { name: "Agrupar por" })).getByRole("button", { name: "Producto" }));
    expect(screen.getByRole("article", { name: "Código 1042" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Tabla" }));
    expect(screen.getByText("1042", { exact: true })).toBeVisible();
  });

  it("muestra tachado el precio normal de la variante que determina el precio de la tarjeta", async () => {
    const original = product();
    const presentation = original.presentations[0];
    const variant = presentation.sizes[0];
    const discounted = product({
      presentations: [{
        ...presentation,
        sizes: [
          { ...variant, salePrice: 400 },
          { ...variant, id: variant.id + 1, salePrice: 440, discountedSalePrice: 352 },
        ],
      }],
    });
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?")) return jsonResponse(paginated([discounted]));
      return jsonResponse([]);
    });

    renderProducts();

    const card = await screen.findByRole("article", { name: "Código 1042 · Coral" });
    expect(within(card).getByText("C$352.00")).toBeVisible();
    expect(card.querySelector("s")).toHaveTextContent("C$440.00");
  });

  it("omite el nombre vacío de una presentación en la cuadrícula", async () => {
    const original = product();
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?page=1&pageSize=40")) return jsonResponse(paginated([product({ presentations: [{ ...original.presentations[0], name: "  " }] })]));
      if (["/api/v1/categories", "/api/v1/sizes", "/api/v1/subcategories"].includes(path)) return jsonResponse([]);
      throw new Error("Unexpected request: " + path);
    });
    renderProducts();
    const user = userEvent.setup();
    await user.click(within(await screen.findByRole("group", { name: "Agrupar por" })).getByRole("button", { name: "Presentación" }));
    const card = screen.getByRole("article", { name: "Código 1042" });
    expect(within(card).getByText("C$1,250.00")).toBeVisible();
    expect(within(card).queryByText("Sin nombre")).not.toBeInTheDocument();
    expect(within(card).getByRole("button", { name: "Ver variantes de Código 1042" })).toBeVisible();
  });

  it("presenta la cuadrícula como un catálogo visual compacto", async () => {
    const presentation = { ...product().presentations[0], primaryImageUrl: "/images/coral.jpg" };
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?page=1&pageSize=40")) {
        return jsonResponse(paginated([product({ presentations: [presentation] })]));
      }
      if (path === "/api/v1/categories" || path === "/api/v1/sizes" || path === "/api/v1/subcategories") return jsonResponse([]);
      throw new Error("Unexpected request: " + path);
    });

    renderProducts();
    const catalog = await screen.findByRole("region", { name: /Cat.*cuadr/ });
    expect(catalog).toHaveClass("grid-cols-2", "sm:grid-cols-3", "lg:grid-cols-4", "xl:grid-cols-5", "2xl:grid-cols-6");
    const image = within(catalog).getByRole("button", { name: "Ver fotos de Código 1042 · Coral" }).querySelector("img");
    expect(image).toHaveAttribute("src", "/images/coral.jpg");
    expect(image).toHaveClass("aspect-square", "object-contain");
  });
  it("omite el nombre de la presentación y destaca las tallas disponibles", async () => {
    const longName = "Pañuelo cuadrado pequeño de satén de seda para la cabeza y accesorios";
    const original = product().presentations[0];
    const presentation = { ...original, name: longName, sizes: ["5.5", "10", "5", "6"].map((sizeName, index) => ({
      ...original.sizes[0], id: 70 + index, sizeName, availableQuantity: sizeName === "6" ? 0 : 1,
    })) };
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?page=1&pageSize=40")) {
        return jsonResponse(paginated([product({ presentations: [presentation] })]));
      }
      if (path === "/api/v1/categories" || path === "/api/v1/sizes" || path === "/api/v1/subcategories") return jsonResponse([]);
      throw new Error("Unexpected request: " + path);
    });

    renderProducts();
    const card = await screen.findByRole("article", { name: "Código 1042 · " + longName });
    expect(within(card).queryByText(longName)).not.toBeInTheDocument();
    expect(within(card).getByText("5 · 5.5 · 10")).toBeVisible();
    const status = within(card).getByText("Disponible", { exact: true });
    expect(status).toBeVisible();
  });

  it("espera a que termine de escribirse el código antes de buscar", async () => {
    const user = userEvent.setup();
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?page=1&pageSize=40")) return jsonResponse(paginated());
      if (path === "/api/v1/categories" || path === "/api/v1/sizes" || path === "/api/v1/subcategories") return jsonResponse([]);
      throw new Error("Unexpected request: " + path);
    });

    renderProducts();
    fireEvent.click(await screen.findByRole("button", { name: "Tabla" }));
    await screen.findByText("1042", { exact: true });
    await user.type(screen.getByRole("searchbox", { name: "Código" }), "1042");

    expect(auth.request.mock.calls.filter(([path]) => String(path).includes("&code=")).length).toBe(0);
    await waitFor(() => {
      expect(auth.request).toHaveBeenCalledWith("/api/v1/products?page=1&pageSize=40&availability=1&code=1042&codeDescending=true");
    }, { timeout: 1200 });
  });

  it("expande el detalle visual usando el ancho disponible", async () => {
    const user = userEvent.setup();
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?page=1&pageSize=40")) return jsonResponse(paginated());
      if (path === "/api/v1/categories" || path === "/api/v1/sizes" || path === "/api/v1/subcategories") return jsonResponse([]);
      throw new Error("Unexpected request: " + path);
    });

    renderProducts();
    await user.click(await screen.findByRole("button", { name: "Ver variantes de Código 1042 · Coral" }));

    const dialog = screen.getByRole("dialog", { name: "Variantes de Coral" });
    expect(dialog).toBeVisible();
    expect(dialog).toHaveClass("max-w-2xl");
    expect(within(dialog).getByRole("table", { name: "Variantes de Coral" })).toBeVisible();
  });
  it("switches to presentation grouping and renders each variant with its image", async () => {
    const user = userEvent.setup();
    const secondPresentation = {
      id: 8,
      name: "Negro",
      sortOrder: 1,
      primaryImageUrl: "/images/negro.jpg",
      sizes: [
        {
          id: 71,
          sizeId: 4,
          sizeName: "L",
          sizeGroupId: 1,
          sizeGroupName: "Ropa",
          quantity: 2,
          receivedQuantity: 2,
          availableQuantity: 2,
          reservedQuantity: 0,
          unavailableQuantity: 0,
          salePrice: 1350,
          unitCostNio: 600,
          discountedSalePrice: null,
          discountCampaignId: null,
          discountCampaignName: null,
        },
      ],
    };
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?page=1&pageSize=40")) return jsonResponse(paginated([product({ primaryImageUrl: "/images/producto.jpg", presentations: [{ ...product().presentations[0], primaryImageUrl: "/images/coral.jpg" }, secondPresentation] })]));
      if (path === "/api/v1/categories") return jsonResponse([]);
      if (path === "/api/v1/sizes") return jsonResponse([]);
      if (path === "/api/v1/subcategories") return jsonResponse([]);
      if (path === "/api/v1/products/42/images?productPresentationId=8") return jsonResponse([
        { ...presentationPrimaryImage(), productPresentationId: 8, webUrl: "/images/negro.jpg" },
      ]);
      throw new Error(`Unexpected request: ${path}`);
    });

    renderProducts();
    fireEvent.click(await screen.findByRole("button", { name: "Tabla" }));
    expect(screen.getAllByText("1042", { exact: true })).toHaveLength(2);
    await user.click(within(await screen.findByRole("group", { name: "Agrupar por" })).getByRole("button", { name: "Presentación" }));

    expect(screen.getAllByRole("row")).toHaveLength(3);
    const rows = screen.getAllByRole("row");
    expect(within(rows[1]).getByRole("img")).toHaveAttribute("src", "/images/coral.jpg");
    expect(within(rows[2]).getByRole("img")).toHaveAttribute("src", "/images/negro.jpg");

    await user.click(screen.getByRole("button", { name: /Cuadr/ }));

    expect(screen.getByRole("article", { name: "Código 1042 · Coral" })).toBeVisible();
    expect(screen.getByRole("article", { name: "Código 1042 · Negro" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Ver variantes de Código 1042 · Negro" }));

    const dialog = screen.getByRole("dialog", { name: "Variantes de Negro" });
    expect(within(dialog).getByRole("heading", { name: "Variantes de Negro" })).toBeVisible();
    expect(within(dialog).getByText("Tienda 1042 · Proveedor VSAT-CRL")).toBeVisible();
    const variantTable = within(dialog).getByRole("table", { name: "Variantes de Negro" });
    expect(variantTable).toHaveTextContent("L");
    expect(variantTable).not.toHaveTextContent("Talla L");
    expect(within(dialog).getByRole("img", { name: "Imagen de Negro" })).toHaveAttribute("src", "/images/negro.jpg");
    expect(variantTable.querySelectorAll("img")).toHaveLength(0);
    await user.click(within(dialog).getByRole("button", { name: "Ampliar imagen de Negro" }));
    const gallery = await screen.findByRole("dialog", { name: /1042.*Negro/ });
    expect(await within(gallery).findByText("1 de 1")).toBeVisible();
    await user.click(within(gallery).getByRole("button", { name: "Cerrar galería" }));
    expect(dialog).toBeVisible();
  });

  it("opens variants from the table and returns to the grid", async () => {
    const user = userEvent.setup();
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?page=1&pageSize=40")) return jsonResponse(paginated());
      if (path === "/api/v1/categories") return jsonResponse([]);
      if (path === "/api/v1/sizes") return jsonResponse([]);
      if (path === "/api/v1/subcategories") return jsonResponse([]);
      throw new Error(`Unexpected request: ${path}`);
    });

    renderProducts();
    fireEvent.click(await screen.findByRole("button", { name: "Tabla" }));
    await screen.findByText("1042", { exact: true });
    const opener = screen.getByRole("button", { name: /Ver variantes de .*Vestido satinado/ });
    await user.click(opener);
    const detail = screen.getByRole("dialog", { name: "Variantes de Coral" });
    expect(detail.tagName).toBe("DIALOG");
    expect(detail).toHaveAttribute("open");
    expect(within(detail).getByRole("button", { name: "Cerrar variantes" })).toHaveFocus();
    fireEvent(detail, new Event("cancel", { cancelable: true }));
    expect(detail).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    await user.click(screen.getByRole("button", { name: /Cuadr/ }));

    expect(screen.getByRole("region", { name: /Cat.*cuadr/ })).toBeVisible();
    expect(screen.queryByRole("table", { name: "Variantes de Vestido satinado" })).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("requests the selected availability filter from the backend", async () => {
    const user = userEvent.setup();
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products")) return jsonResponse(paginated());
      if (path === "/api/v1/categories") return jsonResponse([]);
      if (path === "/api/v1/sizes") return jsonResponse([]);
      if (path === "/api/v1/subcategories") return jsonResponse([]);
      throw new Error(`Unexpected request: ${path}`);
    });

    renderProducts();
    fireEvent.click(await screen.findByRole("button", { name: "Tabla" }));
    await screen.findByText("1042", { exact: true });
    await user.click(screen.getByRole("button", { name: "Disponibilidad" }));
    const reservedOption = screen
      .getAllByRole("option", { name: "Reservado" })
      .find((option) => option.tagName === "BUTTON");
    expect(reservedOption).toBeDefined();
    await user.click(reservedOption!);

    await waitFor(() => {
      expect(auth.request).toHaveBeenCalledWith(
        "/api/v1/products?page=1&pageSize=40&availability=2&codeDescending=true",
      );
    });
  });

  it("opens product movements without a variant id from the actions menu", async () => {
    const user = userEvent.setup();
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?page=1&pageSize=40")) return jsonResponse(paginated());
      if (path === "/api/v1/categories" || path === "/api/v1/sizes" || path === "/api/v1/subcategories") return jsonResponse([]);
      if (path === "/api/v1/products/42/inventory-movements?includeVariants=true") return inventoryHistoryResponse([{
        id: 501,
        productId: 42,
        productVariantId: 70,
        sizeId: 3,
        sizeName: "M",
        variant: "Coral",
        movementDate: "2026-09-12",
        inventoryMovementTypeName: "Venta",
        fromStockBucketName: "Disponible",
        toStockBucketName: "Externo",
        quantity: 1,
        comments: null,
      }], product());
      throw new Error("Unexpected request: " + path);
    });

    renderProducts();
    fireEvent.click(await screen.findByRole("button", { name: "Tabla" }));
    await screen.findByText("1042", { exact: true });
    await user.click(screen.getByRole("button", { name: "Acciones de Vestido satinado" }));
    await user.click(screen.getByRole("menuitem", { name: "Ver movimientos" }));

    const dialog = await screen.findByRole("dialog", { name: "Movimientos de inventario" });
    expect(dialog).toHaveTextContent("Coral");
    expect(auth.request).toHaveBeenCalledWith("/api/v1/products/42/inventory-movements?includeVariants=true", expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(auth.request.mock.calls.some(([path]) => path === "/api/v1/products/42")).toBe(false);
  });

  it("filtra por presentación y talla sin alterar las existencias por fila", async () => {
    const user = userEvent.setup();
    const [coral] = product().presentations;
    const [medium] = coral.sizes;
    const item = product({ presentations: [
      { ...coral, sizes: [medium, { ...medium, id: 71, sizeId: 4, sizeName: "L", availableQuantity: 0 }] },
      { ...coral, id: 8, name: "Negro", sizes: [{ ...medium, id: 80 }] },
    ] });
    const receipt = {
      orderId: 12, movementDate: "2026-09-12T10:00:00Z", inventoryMovementTypeName: "PurchaseReceived",
      fromStockBucketId: 1, toStockBucketId: 2, fromStockBucketName: "External", toStockBucketName: "Available",
    };
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?")) return jsonResponse(paginated([product()]));
      if (path === "/api/v1/products/42/inventory-movements?includeVariants=true") return inventoryHistoryResponse([
        { ...receipt, id: 1, productVariantId: 70, sizeId: 3, sizeName: "M", quantity: 2 },
        { ...receipt, id: 2, productVariantId: 71, sizeId: 4, sizeName: "L", quantity: 3, availableQuantityAfter: 7, saleId: 41, saleReturnId: 5, productInventoryIssueId: 8 },
        { ...receipt, id: 3, productVariantId: 80, sizeId: 3, sizeName: "M", quantity: 4 },
      ], item);
      return jsonResponse([]);
    });
    renderProducts();
    await user.click(await screen.findByRole("button", { name: "Acciones de Vestido satinado" }));
    await user.click(screen.getByRole("menuitem", { name: "Ver movimientos" }));
    const dialog = screen.getByRole("dialog", { name: "Movimientos de inventario" });
    const table = await within(dialog).findByRole("table");
    expect(within(dialog).getByRole("combobox", { name: "Presentación" })).toHaveValue("7");
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Presentación" }), "");
    expect(within(table).getAllByRole("row")).toHaveLength(4);
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Presentación" }), "7");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Talla" }), "4");
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(2);
    expect(within(rows[1]).getAllByRole("cell").at(-1)).toHaveTextContent("7");
    expect(within(rows[1]).getByLabelText("Cambio en disponible · +3")).toBeVisible();
    expect(within(rows[1]).getByRole("link", { name: "Compra #12" })).toHaveAttribute("href", "/purchases/orders/12");
    expect(within(rows[1]).getByRole("link", { name: "Recepción de compra · Devolución #5" })).toHaveAttribute("href", "/sales/41#post-sale-return-5");
    expect(within(rows[1]).getByRole("link", { name: "Incidencia #8" })).toHaveAttribute("href", "/inventory/issues/8");
  });

  it("permite publicar y retirar un producto desde las acciones de la cuadrícula", async () => {
    const user = userEvent.setup();
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?")) return jsonResponse(paginated([product({ isPublishedInCatalog: false })]));
      if (path === "/api/v1/products/42/catalog-publication") return Promise.resolve(new Response(null, { status: 204 }));
      return jsonResponse([]);
    });
    renderProducts();
    const actions = await screen.findByRole("button", { name: "Acciones de Vestido satinado" });
    for (const [label, publish] of [["Publicar en catálogo", true], ["Retirar del catálogo", false]] as const) {
      await user.click(actions);
      await user.click(screen.getByRole("menuitem", { name: label }));
      const dialog = screen.getByRole("dialog", { name: label });
      await user.click(within(dialog).getByRole("button", { name: label }));
      await waitFor(() => expect(dialog).not.toBeInTheDocument());
      expect(auth.request).toHaveBeenCalledWith("/api/v1/products/42/catalog-publication",
        expect.objectContaining({ method: "PATCH", body: JSON.stringify({ isPublishedInCatalog: publish }) }));
    }
  });

  it("opens action menus upward for the last table rows", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "innerHeight", "get").mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const last = this.getAttribute("aria-label")?.includes("Producto final dos");
      return { top: last ? 550 : 60, bottom: last ? 590 : 100, right: 700 } as DOMRect;
    });
    const items = [
      product(),
      product({ id: 43, name: "Producto intermedio" }),
      product({ id: 44, name: "Producto final uno" }),
      product({ id: 45, name: "Producto final dos" }),
    ];
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?page=1&pageSize=40")) return jsonResponse(paginated(items));
      if (path === "/api/v1/categories" || path === "/api/v1/sizes" || path === "/api/v1/subcategories") return jsonResponse([]);
      throw new Error("Unexpected request: " + path);
    });

    renderProducts();
    fireEvent.click(await screen.findByRole("button", { name: "Tabla" }));
    await user.click(await screen.findByRole("button", { name: "Acciones de Producto final dos" }));

    const lastMenu = screen.getByRole("menu", { name: "Acciones de Producto final dos" });
    expect(lastMenu).toHaveClass("fixed");
    expect(lastMenu).toHaveStyle({ top: "398px" });
    expect(lastMenu.parentElement).toBe(document.body);

    await user.click(screen.getByRole("button", { name: "Acciones de Vestido satinado" }));
    expect(screen.getByRole("menu", { name: "Acciones de Vestido satinado" })).toHaveStyle({ top: "108px" });
  });

  it("shows the currency prefix and product thumbnail in the price dialog", async () => {
    const user = userEvent.setup();
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?page=1&pageSize=40")) return jsonResponse(paginated([product({ primaryImageUrl: "/images/vestido.jpg" })]));
      if (path === "/api/v1/categories" || path === "/api/v1/sizes" || path === "/api/v1/subcategories") return jsonResponse([]);
      throw new Error("Unexpected request: " + path);
    });

    renderProducts();
    const card = await screen.findByRole("article", { name: "Código 1042 · Coral" });
    await user.click(within(card).getByRole("button", { name: "Acciones de Vestido satinado" }));
    await user.click(screen.getByRole("menuitem", { name: "Modificar precio" }));

    const dialog = await screen.findByRole("dialog", { name: "Modificar precio" });
    expect(within(dialog).getByText("C$")).toBeVisible();
    expect(within(dialog).getByText("C$520.00")).toBeVisible();
    const price = within(dialog).getByRole("spinbutton", { name: "Nuevo precio" });
    await user.clear(price);
    await user.type(price, "1120");
    expect(within(dialog).getByText("C$600.00")).toBeVisible();
    expect(within(dialog).getByText("Presentación Coral", { exact: false })).toBeVisible();
    expect(within(dialog).getByRole("img", { name: "Imagen de Vestido satinado" })).toHaveAttribute("src", "/images/vestido.jpg");
  });

  it("updates the price of every product variant from the product action menu", async () => {
    const user = userEvent.setup();
    const [coral] = product().presentations;
    const black = { ...coral, id: 8, name: "Negro", sizes: [{ ...coral.sizes[0], id: 71 }] };
    auth.request.mockImplementation((path: string, init?: RequestInit) => {
      if (path.startsWith("/api/v1/products?page=1&pageSize=40")) return jsonResponse(paginated([product({ presentations: [coral, black] })]));
      if (path === "/api/v1/categories" || path === "/api/v1/sizes" || path === "/api/v1/subcategories") return jsonResponse([]);
      if (path === "/api/v1/products/42/price" && init?.method === "PATCH") return Promise.resolve(new Response(null, { status: 204 }));
      throw new Error("Unexpected request: " + path);
    });

    renderProducts();
    fireEvent.click(await screen.findByRole("button", { name: "Tabla" }));
    await user.click(within(screen.getByRole("group", { name: "Agrupar por" })).getByRole("button", { name: "Producto" }));
    await user.click(screen.getByRole("button", { name: "Acciones de Vestido satinado" }));
    await user.click(screen.getByRole("menuitem", { name: "Modificar precio" }));

    const dialog = await screen.findByRole("dialog", { name: "Modificar precio" });
    expect(dialog).toHaveTextContent("Producto completo");
    expect(dialog).toHaveTextContent("Se actualizarán 2 variantes.");
    const input = within(dialog).getByRole("spinbutton", { name: "Nuevo precio" });
    await user.clear(input);
    await user.type(input, "1350");
    await user.click(within(dialog).getByRole("button", { name: "Guardar precio" }));

    await waitFor(() => {
      const call = auth.request.mock.calls.find(([path, init]) => path === "/api/v1/products/42/price" && (init as RequestInit | undefined)?.method === "PATCH");
      expect(call).toBeDefined();
      expect(JSON.parse(String((call?.[1] as RequestInit).body))).toEqual({ salePrice: 1350 });
    });
  });

  it("updates only the selected presentation price when grouped by presentation", async () => {
    const user = userEvent.setup();
    auth.request.mockImplementation((path: string, init?: RequestInit) => {
      if (path.startsWith("/api/v1/products?page=1&pageSize=40")) return jsonResponse(paginated());
      if (path === "/api/v1/categories" || path === "/api/v1/sizes" || path === "/api/v1/subcategories") return jsonResponse([]);
      if (path === "/api/v1/products/42/presentations/7/price" && init?.method === "PATCH") return Promise.resolve(new Response(null, { status: 204 }));
      throw new Error("Unexpected request: " + path);
    });

    renderProducts();
    fireEvent.click(await screen.findByRole("button", { name: "Tabla" }));
    await screen.findByText("1042", { exact: true });
    await user.click(within(await screen.findByRole("group", { name: "Agrupar por" })).getByRole("button", { name: "Presentación" }));
    await user.click(screen.getByRole("button", { name: "Acciones de Vestido satinado" }));
    await user.click(screen.getByRole("menuitem", { name: "Modificar precio" }));

    const dialog = await screen.findByRole("dialog", { name: "Modificar precio" });
    expect(dialog).toHaveTextContent("Presentación Coral");
    await user.click(within(dialog).getByRole("button", { name: "Guardar precio" }));

    await waitFor(() => {
      expect(auth.request).toHaveBeenCalledWith("/api/v1/products/42/presentations/7/price", expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ salePrice: 1250 }),
      }));
    });
  });
  it("filters subcategories by the selected category", async () => {
    const user = userEvent.setup();
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?page=1&pageSize=40")) return jsonResponse(paginated());
      if (path === "/api/v1/categories") return jsonResponse([{ id: 2, name: "Vestidos" }, { id: 3, name: "Tops" }]);
      if (path === "/api/v1/sizes") return jsonResponse([]);
      if (path === "/api/v1/subcategories") return jsonResponse([
        { id: 8, categoryId: 2, name: "Vestidos de noche" },
        { id: 9, categoryId: 3, name: "Camisas" },
      ]);
      throw new Error("Unexpected request: " + path);
    });

    renderProducts();
    fireEvent.click(await screen.findByRole("button", { name: "Tabla" }));
    await screen.findByText("1042", { exact: true });
    await user.click(screen.getByRole("button", { name: "Categoría" }));
    await user.click(within(screen.getByRole("listbox", { name: "Categoría" })).getByRole("option", { name: "Vestidos" }));
    await user.click(screen.getByRole("button", { name: "Subcategoría" }));

    const subcategoryList = screen.getByRole("listbox", { name: "Subcategoría" });
    expect(within(subcategoryList).getByRole("option", { name: "Vestidos de noche" })).toBeVisible();
    expect(within(subcategoryList).queryByRole("option", { name: "Camisas" })).not.toBeInTheDocument();
  });


  it("abre las imágenes en un modal desde el menú de acciones del producto", async () => {
    const user = userEvent.setup();
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?page=1&pageSize=40")) return jsonResponse(paginated());
      if (path === "/api/v1/categories" || path === "/api/v1/sizes" || path === "/api/v1/subcategories") return jsonResponse([]);
      if (path === "/api/v1/products/42/images") return jsonResponse([{ ...presentationPrimaryImage(), id: 44, productPresentationId: null, thumbnailUrl: "/images/general.webp" }]);
      if (path === "/api/v1/products/42/images?productPresentationId=7") return jsonResponse([presentationPrimaryImage()]);
      throw new Error("Unexpected request: " + path);
    });

    renderProducts();
    fireEvent.click(await screen.findByRole("button", { name: "Tabla" }));
    await screen.findByText("1042", { exact: true });
    await user.click(screen.getByRole("button", { name: "Acciones de Vestido satinado" }));
    await user.click(screen.getByRole("menuitem", { name: "Gestionar imágenes" }));

    expect(await screen.findByRole("img", { name: "Coral — imagen principal" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Generales" }));
    expect(await screen.findByRole("img", { name: "Producto — imagen principal" })).toHaveAttribute("src", "/images/general.webp");
    expect(auth.request).toHaveBeenCalledWith("/api/v1/products/42/images");
    expect(auth.request).toHaveBeenCalledWith("/api/v1/products/42/images?productPresentationId=7");
  });

  it("mantiene la galería disponible al cambiar de tabla a cuadrícula", async () => {
    const user = userEvent.setup();
    auth.request.mockImplementation((path: string) => {
      if (path.startsWith("/api/v1/products?page=1&pageSize=40")) return jsonResponse(paginated());
      if (path === "/api/v1/categories" || path === "/api/v1/sizes" || path === "/api/v1/subcategories") return jsonResponse([]);
      if (path === "/api/v1/products/42/images") return jsonResponse([]);
      if (path === "/api/v1/products/42/images?productPresentationId=7") return jsonResponse([presentationPrimaryImage()]);
      throw new Error("Unexpected request: " + path);
    });

    renderProducts();
    fireEvent.click(await screen.findByRole("button", { name: "Tabla" }));
    await screen.findByText("1042", { exact: true });
    await user.click(screen.getByRole("button", { name: "Acciones de Vestido satinado" }));
    await user.click(screen.getByRole("menuitem", { name: "Gestionar imágenes" }));
    await screen.findByRole("img", { name: "Coral — imagen principal" });
    await user.click(screen.getByRole("button", { name: "Cerrar galería" }));
    await user.click(screen.getByRole("button", { name: /Cuadr/ }));

    const card = screen.getByRole("article", { name: "Código 1042 · Coral" });
    await user.click(within(card).getByRole("button", { name: "Acciones de Vestido satinado" }));
    await user.click(screen.getByRole("menuitem", { name: "Gestionar imágenes" }));
    const gridGallery = screen.getByRole("dialog", { name: "Galería de Código 1042 · Coral" });
    expect(await within(gridGallery).findByRole("region", { name: "Imágenes de Coral" })).toBeVisible();
    await user.click(within(gridGallery).getByRole("button", { name: "Cerrar galería" }));
    await user.click(within(card).getByRole("button", { name: "Ver variantes de Código 1042 · Coral" }));
    const dialog = screen.getByRole("dialog", { name: "Variantes de Coral" });
    expect(within(dialog).getByRole("table", { name: "Variantes de Coral" })).toBeVisible();
    expect(within(dialog).queryByRole("button", { name: "Gestionar imágenes" })).not.toBeInTheDocument();
  });

  it("actualiza la miniatura de la presentación cuando cambia la principal", async () => {
    const user = userEvent.setup();
    let images = [presentationPrimaryImage(), presentationSecondaryImage()];
    auth.request.mockImplementation((path: string, init?: RequestInit) => {
      if (path.startsWith("/api/v1/products?page=1&pageSize=40")) return jsonResponse(paginated());
      if (path === "/api/v1/categories" || path === "/api/v1/sizes" || path === "/api/v1/subcategories") return jsonResponse([]);
      if (path === "/api/v1/products/42/images?productPresentationId=7") return jsonResponse(images);
      if (path === "/api/v1/products/42/images" && init?.method === "PUT") {
        images = [
          { ...presentationSecondaryImage(), isPrimary: true, sortOrder: 0 },
          { ...presentationPrimaryImage(), isPrimary: false, sortOrder: 1 },
        ];
        return jsonResponse(images);
      }
      if (path === "/api/v1/products/42/images") return jsonResponse([]);
      throw new Error("Unexpected request: " + path);
    });

    renderProducts();
    fireEvent.click(await screen.findByRole("button", { name: "Tabla" }));
    await screen.findByText("1042", { exact: true });
    await user.click(screen.getByRole("button", { name: "Acciones de Vestido satinado" }));
    await user.click(screen.getByRole("menuitem", { name: "Gestionar imágenes" }));
    await user.click(await screen.findByRole("button", { name: "Marcar como principal: Coral — imagen 2" }));

    await waitFor(() => {
      expect(screen.getByRole("img", { name: "Imagen de Vestido satinado" })).toHaveAttribute(
        "src",
        presentationSecondaryImage().thumbnailUrl,
      );
    });

    await user.click(screen.getByRole("button", { name: "Cerrar galería" }));
    await user.click(screen.getByRole("button", { name: "Ver fotos del código 1042" }));
    const preview = screen.getByRole("dialog", { name: "Galería de Código 1042 · Coral" });
    expect(await within(preview).findByText("1 de 2")).toBeVisible();
    expect(within(preview).getByRole("img", { name: /Foto 1/ })).toHaveAttribute("src", presentationSecondaryImage().webUrl);
    await user.click(within(preview).getByRole("button", { name: "Foto siguiente" }));
    expect(within(preview).getByRole("img", { name: /Foto 2/ })).toHaveAttribute("src", presentationPrimaryImage().webUrl);
    await user.click(within(preview).getByRole("button", { name: "Cerrar galería" }));
    expect(preview).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cuadrícula" }));
    await user.click(screen.getByRole("button", { name: "Ver fotos de Código 1042 · Coral" }));
    const gridPreview = screen.getByRole("dialog", { name: "Galería de Código 1042 · Coral" });
    expect(await within(gridPreview).findByText("1 de 2")).toBeVisible();
    await user.click(within(gridPreview).getByRole("button", { name: "Gestionar imágenes" }));
    const editor = within(gridPreview).getByRole("region", { name: "Imágenes de Coral" });
    expect(within(editor).getByRole("button", { name: /Marcar como principal/ })).toBeVisible();
    expect(within(editor).getAllByRole("button", { name: /Eliminar/ })).toHaveLength(2);
    await user.click(within(gridPreview).getByRole("button", { name: "Ocultar edición" }));
    expect(within(gridPreview).getByText("1 de 2")).toBeVisible();
  });
});
