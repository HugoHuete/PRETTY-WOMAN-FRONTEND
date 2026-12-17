import { useEffect, useReducer, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";

const operations = {
  "+": (left: number, right: number) => left + right,
  "-": (left: number, right: number) => left - right,
  "*": (left: number, right: number) => left * right,
  "/": (left: number, right: number) => left / right,
};

type Operation = keyof typeof operations;
type HistoryEntry = { expression: string; result: string };
type Calculation = {
  history: HistoryEntry[];
  display: string;
  expression: string;
  left: number;
  operation: Operation | null;
  startEntry: boolean;
};

const historyLimit = 20;
const initialCalculation: Calculation = { history: [], display: "0", expression: "", left: 0, operation: null, startEntry: true };
const errorDisplay = "Error";
const maxDecimals = 4;
const resultFormat = new Intl.NumberFormat("es-ES", {
  maximumFractionDigits: maxDecimals,
  useGrouping: false,
});

const symbols: Record<string, string> = { Backspace: "⌫", "/": "÷", "*": "×", "-": "−", ".": "," };

function isOperation(key: string): key is Operation {
  return Object.hasOwn(operations, key);
}

function loadCalculation(storageKey: string): Calculation {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    if (Array.isArray(stored)) {
      const history = stored.filter((entry): entry is HistoryEntry =>
        typeof entry?.expression === "string" && typeof entry?.result === "string",
      ).slice(0, historyLimit);
      return { ...initialCalculation, history };
    }
  } catch {
    // The calculator can still keep history in memory.
  }
  return initialCalculation;
}

function calculate(state: Calculation, key: string): Calculation {
  if (key === "AC") return { ...initialCalculation, history: state.history };

  if (key === "=" || isOperation(key)) {
    if (state.display === errorDisplay || (key === "=" && (!state.operation || state.startEntry)))
      return state;

    const number = Number(state.display);
    const result = state.operation && !state.startEntry ? operations[state.operation](state.left, number) : number;
    if (!Number.isFinite(result)) return { ...initialCalculation, history: state.history, display: errorDisplay };

    if (key === "=") {
      const completed = {
        expression: state.expression + " " + state.display.replace(".", ","),
        result: resultFormat.format(result),
      };
      return {
        ...initialCalculation,
        history: [completed, ...state.history].slice(0, historyLimit),
        display: String(result),
        left: result,
      };
    }

    const symbol = symbols[key] ?? key;
    const expression = state.operation && state.startEntry
      ? state.expression.slice(0, -1) + symbol
      : [state.expression, resultFormat.format(number), symbol].filter(Boolean).join(" ");
    return { ...state, display: String(result), expression, left: result, operation: key, startEntry: true };
  }

  if (key === "Backspace") {
    if (state.startEntry) return state;
    const shortened = state.display.slice(0, -1);
    return { ...state, display: shortened && shortened !== "-" ? shortened : "0" };
  }

  const entry = state.startEntry ? "0" : state.display;
  if (key === ".") {
    if (entry.includes(".")) return state;
    return { ...state, display: entry + ".", startEntry: false };
  }

  const decimalIndex = entry.indexOf(".");
  if (entry.length >= 16 || (decimalIndex >= 0 && entry.length - decimalIndex - 1 >= maxDecimals)) return state;
  return { ...state, display: entry === "0" ? key : entry + key, startEntry: false };
}

const keypad = [
  ["AC", "Limpiar"], ["Backspace", "Borrar último dígito"], ["/", "Dividir"], ["*", "Multiplicar"],
  ["7"], ["8"], ["9"], ["-", "Restar"],
  ["4"], ["5"], ["6"], ["+", "Sumar"],
  ["1"], ["2"], ["3"], ["=", "Calcular resultado"],
  ["0"], [".", "Separador decimal"],
];

export function FloatingCalculator({ userId }: { userId: string }) {
  const storageKey = `pw-calculator-history:${userId}`;
  const [open, setOpen] = useState(false);
  const [calculation, press] = useReducer(calculate, storageKey, loadCalculation);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const displayRef = useRef<HTMLOutputElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    dialog.showModal();
    displayRef.current?.focus();
    return () => {
      dialog.close();
      triggerRef.current?.focus();
    };
  }, [open]);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(calculation.history));
    } catch {
      // Keep the current history available when storage is disabled.
    }
  }, [calculation.history, storageKey]);

  const handleKey = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Enter" && event.target !== displayRef.current) return;

    const key = { Enter: "=", Delete: "AC", ",": "." }[event.key] ?? event.key;
    if (!/^\d$/.test(key) && !isOperation(key) && ![".", "=", "AC", "Backspace"].includes(key)) return;
    event.preventDefault();
    event.stopPropagation();
    press(key);
    displayRef.current?.focus();
  };

  return (
    <>
      <button ref={triggerRef} type="button" aria-label="Abrir calculadora" title="Calculadora" aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 grid size-12 place-items-center rounded-full bg-pw-brand-deep text-white shadow-lg hover:bg-pw-brand focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-pw-brand sm:right-6">
        <svg aria-hidden="true" className="size-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
          <rect x="5" y="2" width="14" height="20" rx="3" />
          <path d="M8 7h8M8.5 11h1m5 0h1m-7 4h1m5 0h1m-7 4h1m5 0h1" />
        </svg>
      </button>
      {open ? createPortal(
        <dialog ref={dialogRef} aria-labelledby="floating-calculator-title" onKeyDown={handleKey}
          onCancel={(event) => { event.preventDefault(); setOpen(false); }}
          onClick={(event) => { if (event.target === event.currentTarget) setOpen(false); }}
          className="fixed inset-auto right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] m-0 max-h-[calc(100dvh-2rem)] w-[min(20rem,calc(100%-2rem))] max-w-none overflow-y-auto rounded-2xl border border-pw-line bg-pw-surface p-0 text-pw-ink shadow-2xl backdrop:bg-black/40 sm:right-6">
          <div className="space-y-3 p-4">
            <header className="flex items-center justify-between gap-2">
              <h2 id="floating-calculator-title" className="font-extrabold">Calculadora</h2>
              <button type="button" aria-label="Cerrar calculadora" onClick={() => setOpen(false)}
                className="grid size-10 place-items-center rounded-lg border border-pw-line text-xl hover:bg-pw-canvas">×</button>
            </header>
            {calculation.expression ? (
              <p aria-label="Operación" className="break-words text-right text-sm tabular-nums text-pw-muted">
                {calculation.expression}{calculation.startEntry ? "" : " " + calculation.display.replace(".", ",")}
              </p>
            ) : null}
            <output ref={displayRef} tabIndex={0} aria-label="Resultado" aria-live="polite"
              className="block min-h-14 break-all rounded-lg bg-pw-canvas px-3 py-2 text-right text-2xl font-extrabold tabular-nums focus-visible:outline-2 focus-visible:outline-pw-brand">
              {calculation.startEntry && calculation.display !== errorDisplay
                ? resultFormat.format(Number(calculation.display))
                : calculation.display.replace(".", ",")}
            </output>
            <div className="grid grid-cols-4 gap-2">
              {keypad.map(([key, label]) => (
                <button key={key} type="button" aria-label={label} onClick={() => press(key)}
                  className={`min-h-11 rounded-lg text-sm font-extrabold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pw-brand ${
                    key === "=" ? "row-span-2 bg-pw-brand-deep text-white hover:bg-pw-brand"
                    : isOperation(key) ? "bg-pw-brand-soft text-pw-brand-deep hover:bg-pw-brand/20"
                    : "border border-pw-line bg-pw-canvas hover:bg-pw-brand-soft"
                  } ${key === "0" ? "col-span-2" : ""}`}>
                  {symbols[key] ?? key}
                </button>
              ))}
            </div>
            <details className="group border-t border-pw-line pt-2">
              <summary className="flex min-h-10 cursor-pointer items-center justify-between rounded-lg px-2 text-sm font-extrabold hover:bg-pw-canvas focus-visible:outline-2 focus-visible:outline-pw-brand">
                Historial
                <span className="flex items-center gap-2 text-pw-muted">
                  {calculation.history.length}
                  <span aria-hidden="true" className="transition-transform group-open:rotate-90">›</span>
                </span>
              </summary>
              {calculation.history.length ? (
                <ol aria-label="Cálculos recientes" className="max-h-44 divide-y divide-pw-line overflow-y-auto overscroll-contain">
                  {calculation.history.map((entry, index) => (
                    <li key={index} className="px-2 py-2 text-right">
                      <p className="break-words text-xs tabular-nums text-pw-muted">{entry.expression}</p>
                      <p className="break-all text-sm font-extrabold tabular-nums">{entry.result}</p>
                    </li>
                  ))}
                </ol>
              ) : <p className="px-2 py-2 text-sm text-pw-muted">Aún no hay cálculos guardados.</p>}
            </details>
          </div>
        </dialog>,
        document.body,
      ) : null}
    </>
  );
}
