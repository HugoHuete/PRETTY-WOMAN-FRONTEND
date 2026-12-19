import { useCallback, useEffect, useRef, useState } from "react";
import { fetchProductPresentationImages, type RequestFn } from "./product-images-api";
import type { ProductDTO, ProductImageDTO } from "./product-types";

import { ProductPresentationImages } from "./product-presentation-images";

export type ProductPhotoTarget = {
  product: ProductDTO;
  presentationId?: number;
  startInManagement?: boolean;
  initialScope?: number | null;
  cover?: string | null;
  coverImage?: ProductImageDTO;
};

const control = "min-h-11 rounded-lg border border-pw-line px-3 text-sm font-bold hover:bg-pw-brand-soft focus-visible:outline-2 focus-visible:outline-pw-brand disabled:opacity-40";

export function ProductPhotoGallery({ target, request, onImagesChange, onGeneralImagesEdited, onClose }: {
  target: ProductPhotoTarget;
  request: RequestFn;
  onImagesChange: (id: number, images: ProductImageDTO[]) => void;
  onGeneralImagesEdited: () => void;
  onClose: () => void;
}) {
  const { product, presentationId, cover, coverImage } = target;
  const inferredScope = presentationId ?? coverImage?.productPresentationId
    ?? product.presentations.find(presentation => cover && presentation.primaryImageUrl === cover)?.id ?? null;
  const initialScope = target.initialScope === undefined ? inferredScope : target.initialScope;
  const [managing, setManaging] = useState(target.startInManagement ?? false);
  const [scope, setScope] = useState<number | null>(initialScope);
  const [groups, setGroups] = useState<Record<string, ProductImageDTO[]>>({});
  const [failedScope, setFailedScope] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [selectedId, setSelectedId] = useState<number | undefined>(coverImage?.id);
  const dialog = useRef<HTMLDialogElement>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const key = String(scope);
  const loaded = groups[key];
  const failed = failedScope === key;
  const presentation = product.presentations.find(item => item.id === scope);
  const photos = loaded ?? [];
  const selectedIndex = Math.max(0, photos.findIndex(photo => photo.id === selectedId ||
    (selectedId === undefined && scope === initialScope && !!cover && (photo.webUrl === cover || photo.thumbnailUrl === cover))));
  const photo = photos[selectedIndex];
  const source = photo?.webUrl ?? (loaded ? null : scope === inferredScope ? coverImage?.webUrl ?? cover : presentation?.primaryImageUrl);
  const title = ["Código " + product.code, presentation?.name].filter(Boolean).join(" · ");

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useEffect(() => {
    if (loaded) return;
    let active = true;
    void fetchProductPresentationImages(request, product.id, scope).then(images => {
      if (!active) return;
      const sorted = [...images].sort((a, b) =>
        Number(b.isPrimary) - Number(a.isPrimary) || a.sortOrder - b.sortOrder || a.id - b.id);
      setGroups(current => ({ ...current, [key]: sorted }));
    }).catch(() => { if (active) setFailedScope(key); });
    return () => { active = false; };
  }, [attempt, key, loaded, product.id, request, scope]);

  const updatePresentationImages = useCallback((id: number, images: ProductImageDTO[]) => {
    setGroups(current => ({ ...current, [String(id)]: images }));
    onImagesChange(id, images);
  }, [onImagesChange]);

  const updateGeneralImages = useCallback((images: ProductImageDTO[]) => {
    setGroups(current => ({ ...current, null: images }));
  }, []);

  function step(offset: number) {
    if (photos.length < 2) return;
    const next = (selectedIndex + offset + photos.length) % photos.length;
    setSelectedId(photos[next].id);
  }

  function closeGallery() {
    dialog.current?.close();
    onClose();
  }

  function chooseScope(next: number | null) {
    if (next === scope) return;
    setFailedScope(undefined);
    setScope(next);
    setSelectedId(undefined);
  }

  return <dialog ref={dialog} aria-label={"Galería de " + title}
    className="m-auto max-h-[95dvh] w-[calc(100%-1rem)] max-w-5xl overflow-y-auto rounded-2xl border border-pw-line bg-white text-pw-ink shadow-2xl backdrop:bg-black/70"
    onCancel={event => { event.preventDefault(); closeGallery(); }} onClick={event => {
      if (event.target !== event.currentTarget) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom)
        closeGallery();
    }}
    onKeyDown={event => {
      if (!event.defaultPrevented && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
        event.preventDefault();
        step(event.key === "ArrowLeft" ? -1 : 1);
      }
    }}>
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-pw-line px-4 py-3">
      <h2 className="font-extrabold">{title}</h2>
      <div className="flex shrink-0 items-center gap-2">
        <button type="button" className={control} aria-expanded={managing} onClick={() => setManaging(!managing)}>
          {managing ? "Ocultar edición" : "Gestionar imágenes"}
        </button>
        <button type="button" className={control} aria-label="Cerrar galería" autoFocus onClick={closeGallery}>×</button>
      </div>
    </header>
    {(managing || presentationId === undefined) && product.presentations.length > 0 && (
      <div aria-label="Fotos por presentación" role="group" className="flex gap-2 overflow-x-auto px-4 py-3">
        <button type="button" className={control + " shrink-0 aria-pressed:bg-pw-brand-soft"} aria-pressed={scope === null}
          onClick={() => chooseScope(null)}>Generales</button>
        {product.presentations.map((item, index) => <button key={item.id} type="button"
          className={control + " shrink-0 aria-pressed:bg-pw-brand-soft"} aria-pressed={scope === item.id}
          onClick={() => chooseScope(item.id)}>{item.name?.trim() || "Presentación " + (index + 1)}</button>)}
      </div>
    )}
    <div className={managing ? "grid gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" : undefined}>
      <div className="min-w-0">
        <div className="bg-pw-canvas touch-pan-y"
          onTouchStart={event => {
            const touch = event.touches[0];
            touchStart.current = { x: touch.clientX, y: touch.clientY };
          }}
          onTouchCancel={() => { touchStart.current = null; }}
          onTouchEnd={event => {
            const start = touchStart.current;
            touchStart.current = null;
            if (!start) return;
            const touch = event.changedTouches[0];
            const dx = touch.clientX - start.x;
            if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(touch.clientY - start.y)) step(dx < 0 ? 1 : -1);
          }}>
          {source ? <img className={"mx-auto w-full object-contain " + (managing ? "h-[36dvh] lg:h-[55dvh]" : "h-[min(55dvh,42rem)]")}
            src={source} alt={title + (photo ? " · Foto " + (selectedIndex + 1) : "")} draggable={false} /> : null}
          {loaded && !source && <p className="p-8 text-center text-sm text-pw-muted">Aún no hay imágenes.</p>}
        </div>
        {!loaded && <div className="px-4 py-3 text-center text-sm">
          {failed ? <><p role="alert">No se pudieron cargar las fotos.</p>
            <button type="button" className={control + " mt-2"} onClick={() => {
              setFailedScope(undefined);
              setAttempt(current => current + 1);
            }}>Reintentar</button></> : <p role="status">Cargando imágenes…</p>}
        </div>}
        {!!photos.length && <div className="px-4 py-3">
          <div className="flex items-center justify-center gap-4">
            <button type="button" className={control} aria-label="Foto anterior" disabled={photos.length < 2} onClick={() => step(-1)}>←</button>
            <span role="status" className="text-sm tabular-nums">{selectedIndex + 1} de {photos.length}</span>
            <button type="button" className={control} aria-label="Foto siguiente" disabled={photos.length < 2} onClick={() => step(1)}>→</button>
          </div>
          {photos.length > 1 && <div className="mt-3 flex gap-2 overflow-x-auto p-1">
            {photos.map((item, index) => <button key={item.id} type="button" aria-label={"Ver foto " + (index + 1)}
              aria-pressed={index === selectedIndex} onClick={() => setSelectedId(item.id)}
              className="size-14 shrink-0 rounded-lg border border-pw-line aria-pressed:ring-2 aria-pressed:ring-pw-brand focus-visible:outline-2 focus-visible:outline-pw-brand">
              <img src={item.thumbnailUrl} alt="" loading="lazy" className="size-full rounded-lg object-cover" />
            </button>)}
          </div>}
        </div>}
      </div>
      {managing && loaded && <div className="min-w-0 bg-pw-canvas p-3 sm:p-4">
        <ProductPresentationImages key={key} request={request} productId={product.id} presentationId={scope}
          presentationName={presentation ? presentation.name?.trim() || "Presentación" : "Producto"}
          initialImages={loaded} showImageZoom={false} onImagesChange={updatePresentationImages}
          onGeneralImagesChange={updateGeneralImages} onImagesEdited={scope === null ? onGeneralImagesEdited : undefined} />
      </div>}
    </div>
  </dialog>;
}
