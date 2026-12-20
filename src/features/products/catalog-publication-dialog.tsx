import { useState } from "react";
import { ConfirmDialog } from "../../shared/ui/confirm-dialog";
import type { RequestFn } from "./product-images-api";

export type CatalogPublicationTarget = { kind: "products" | "orders"; id: number; publish: boolean };

export function CatalogPublicationDialog({ target, request, onSaved, onClose }: {
  target: CatalogPublicationTarget;
  request: RequestFn;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isOrder = target.kind === "orders";
  const label = target.publish ? "Publicar en catálogo" : "Retirar del catálogo";
  const scope = isOrder ? "todos los productos de esta orden, con todas sus presentaciones" : "el producto completo, con todas sus presentaciones";
  const effect = target.publish ? "Las presentaciones con stock disponible aparecerán en el catálogo público."
    : "Las presentaciones se ocultarán del catálogo público.";

  async function save() {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const response = await request(`/api/v1/${target.kind}/${target.id}/catalog-publication`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPublishedInCatalog: target.publish }),
      });
      if (!response.ok) {
        const problem = await response.json().catch(() => null) as { detail?: string; title?: string } | null;
        throw new Error(problem?.detail ?? problem?.title ?? "No se pudo actualizar la publicación.");
      }
      onSaved();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo actualizar la publicación.");
    } finally {
      setPending(false);
    }
  }

  return <ConfirmDialog open title={isOrder ? label + " los productos de la orden" : label}
    description={`El cambio se aplica a ${scope}. ${effect}`}
    confirmLabel={label} isPending={pending} error={error}
    onConfirm={() => void save()} onClose={onClose} />;
}
