export type ProductVariantDTO = {
  id: number;
  sizeId: number;
  sizeName: string | null;
  sizeGroupId: number | null;
  sizeGroupName: string | null;
  quantity: number;
  receivedQuantity: number;
  availableQuantity: number;
  reservedQuantity: number;
  unavailableQuantity: number;
  salePrice: number;
  unitCostNio: number;
  discountedSalePrice: number | null;
  discountCampaignId: number | null;
  discountCampaignName: string | null;
};

export type ProductPresentationDTO = {
  id: number;
  name: string | null;
  colorId?: number | null;
  sortOrder: number;
  primaryImageUrl: string | null;
  sizes: ProductVariantDTO[];
};


export type ProductImageDTO = {
  id: number;
  thumbnailUrl: string;
  webUrl: string;
  productPresentationId: number | null;
  isPrimary: boolean;
  sortOrder: number;
};

export type ProductDTO = {
  id: number;
  supplierProductCode: string;
  code: number;
  name: string;
  isPublishedInCatalog?: boolean;
  subcategoryId: number;
  subcategoryName: string | null;
  categoryId: number | null;
  categoryName: string | null;
  primaryImageUrl: string | null;
  presentations: ProductPresentationDTO[];
};

export type ProductCategory = { id: number; name: string };
export type ProductSubcategory = { id: number; categoryId: number; name: string; categoryName?: string | null };
export type ProductInventoryMovementDTO = {
  id: number;
  productId: number;
  productVariantId: number;
  sizeId: number;
  sizeName: string | null;
  variant: string | null;
  movementDate: string;
  inventoryMovementTypeName: string | null;
  fromStockBucketId?: number;
  toStockBucketId?: number;
  fromStockBucketName: string | null;
  toStockBucketName: string | null;
  quantity: number;
  availableQuantityAfter?: number;
  orderId?: number | null;
  saleId?: number | null;
  saleExchangeId?: number | null;
  saleReturnId?: number | null;
  productInventoryIssueId?: number | null;
  inventoryAdjustmentId?: number | null;
  comments?: string | null;
};
export type ProductInventoryHistoryDTO = {
  movements: ProductInventoryMovementDTO[];
  presentations: (Pick<ProductPresentationDTO, "id" | "name"> & { sizes: Pick<ProductVariantDTO, "id" | "sizeId" | "sizeName">[] })[];
};
export type ProductSize = { id: number; name: string };

export type PaginatedProducts = {
  items: ProductDTO[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  hasPreviousPage: boolean;
  hasNextPage: boolean;
};

export type ProductColor = { id: number; name: string; hexCode: string };

export type ProductFilters = {
  page: number;
  pageSize: number;
  codeDescending?: boolean;
  availability: string;
  code: string;
  categoryId: string;
  subcategoryId: string;
  colorIds?: string[];
  isPublishedInCatalog?: string;
  sizeId: string;
};

export type ProductAvailability = "available" | "reserved" | "unavailable";

export const defaultProductFilters: ProductFilters = {
  page: 1,
  pageSize: 40,
  codeDescending: true,
  availability: "1",
  code: "",
  categoryId: "",
  subcategoryId: "",
  sizeId: "",
};

export function buildProductsPath(filters: ProductFilters): string {
  const params = new URLSearchParams();
  params.set("page", String(filters.page));
  params.set("pageSize", String(filters.pageSize));

  if (filters.availability.trim()) params.set("availability", filters.availability.trim());
  if (filters.code.trim()) params.set("code", filters.code.trim());
  if (filters.categoryId.trim()) params.set("categoryId", filters.categoryId.trim());
  if (filters.subcategoryId.trim()) params.set("subcategoryId", filters.subcategoryId.trim());
  if (filters.isPublishedInCatalog === "true" || filters.isPublishedInCatalog === "false") {
    params.set("isPublishedInCatalog", filters.isPublishedInCatalog);
  }
  for (const colorId of filters.colorIds ?? []) params.append("colorIds", colorId);
  if (filters.sizeId.trim()) params.set("sizeId", filters.sizeId.trim());
  if (filters.codeDescending !== undefined) params.set("codeDescending", String(filters.codeDescending));

  return `/api/v1/products?${params.toString()}`;
}

export function productTotals(product: ProductDTO) {
  return product.presentations.reduce(
    (totals, presentation) =>
      presentation.sizes.reduce(
        (next, size) => ({
          available: next.available + size.availableQuantity,
          reserved: next.reserved + size.reservedQuantity,
          unavailable: next.unavailable + size.unavailableQuantity,
        }),
        totals,
      ),
    { available: 0, reserved: 0, unavailable: 0 },
  );
}

export function productAvailability(product: ProductDTO): ProductAvailability {
  const totals = productTotals(product);
  if (totals.available > 0) return "available";
  if (totals.reserved > 0) return "reserved";
  return "unavailable";
}

export function productAvailabilityLabel(value: ProductAvailability): string {
  return {
    available: "Disponible",
    reserved: "Reservado",
    unavailable: "No disponible",
  }[value];
}

export function productAvailabilityTone(
  value: ProductAvailability,
): "success" | "warning" | "danger" {
  return { available: "success", reserved: "warning", unavailable: "danger" }[value] as "success" | "warning" | "danger";
}

export function formatProductPrice(value: number): string {
  return new Intl.NumberFormat("es-NI", {
    style: "currency",
    currency: "NIO",
  }).format(value);
}

export function productPresentationLabel(count: number): string {
  return `${count} ${count === 1 ? "presentación" : "presentaciones"}`;
}

export function productSizeCount(product: ProductDTO): number {
  return new Set(product.presentations.flatMap((presentation) => presentation.sizes.map((size) => size.sizeId))).size;
}
