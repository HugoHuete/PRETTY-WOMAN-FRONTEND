import { expect, it, vi } from "vitest";
import { getSharedSaleCart } from "./sales-api";

it("loads all distinct cart products in one request", async () => {
  const id = "01234567-89ab-cdef-0123-456789abcdef";
  const { signal } = new AbortController();
  const items = [
    { productId: 7, variantId: 71, quantity: 1 },
    { productId: 7, variantId: 72, quantity: 1 },
    { productId: 9, variantId: 91, quantity: 1 },
  ];
  const products = [{ id: 7, presentations: [{ sizes: [{ id: 71 }, { id: 72 }, { id: 73 }] }] }];
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json({ items: items.map((original) => ({ original })) }))
    .mockResolvedValueOnce(Response.json({ items: products }));

  await expect(getSharedSaleCart(request, id, signal)).resolves.toEqual({ items, products });
  expect(request.mock.calls).toEqual([
    [`/api/v1/catalog/selections/${id}`, { signal }],
    ["/api/v1/products?pageSize=2&productIds=7&productIds=9", { signal }],
  ]);
});
