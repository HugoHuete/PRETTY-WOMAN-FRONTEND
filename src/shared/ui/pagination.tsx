type PaginationProps = {
  page: number;
  totalPages: number;
  appearance?: "default" | "panel";
  onPageChange: (page: number) => void;
};

export function Pagination({ page, totalPages, onPageChange, appearance = "default" }: PaginationProps) {
  const panel = appearance === "panel";
  const buttonClass = "min-h-11 rounded-lg border border-pw-line px-3 font-bold text-pw-ink hover:bg-pw-canvas disabled:cursor-not-allowed disabled:opacity-50";
  const panelButton = panel ? " inline-flex items-center justify-center gap-2 bg-pw-surface focus-visible:outline-2 focus-visible:outline-pw-brand" : "";
  return (
    <nav aria-label="Paginación" className={panel
      ? "grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-xl border border-pw-line bg-pw-surface px-3 py-2.5 text-sm sm:px-4"
      : "flex items-center justify-between gap-3 text-sm"}>
      <button
        className={buttonClass + panelButton + (panel ? " justify-self-start" : "")} aria-label={panel ? "Anterior" : undefined}
        type="button"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        {panel ? <>
          <PageArrow />
          <span className="hidden sm:inline">Anterior</span>
        </> : "Anterior"}
      </button>
      <span className={panel ? "rounded-lg bg-pw-canvas px-3 py-2 text-center text-pw-muted tabular-nums" : "text-pw-muted"}>
        Página <strong className="text-pw-ink">{page}</strong> de {totalPages}
      </span>
      <button
        className={buttonClass + panelButton + (panel ? " justify-self-end" : "")} aria-label={panel ? "Siguiente" : undefined}
        type="button"
        disabled={page >= totalPages}
        onClick={() => onPageChange(page + 1)}
      >
        {panel ? <>
          <span className="hidden sm:inline">Siguiente</span>
          <PageArrow next />
        </> : "Siguiente"}
      </button>
    </nav>
  );
}

function PageArrow({ next = false }: { next?: boolean }) {
  return <svg aria-hidden="true" className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d={next ? "M5 12h14m-6-6 6 6-6 6" : "M19 12H5m6-6-6 6 6 6"} />
  </svg>;
}
