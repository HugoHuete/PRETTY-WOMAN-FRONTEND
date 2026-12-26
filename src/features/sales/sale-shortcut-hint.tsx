export function SaleShortcutHint({ letter }: { letter: "A" | "P" }) {
  const isMac = /Mac/i.test(navigator.platform);

  return (
    <kbd aria-hidden="true" className="hidden whitespace-nowrap rounded border border-current/25 px-1 py-0.5 font-sans text-[10px] font-medium leading-none [@media(hover:hover)_and_(pointer:fine)]:inline-block">
      {isMac ? `⌥ ⇧ ${letter}` : `Alt ⇧ ${letter}`}
    </kbd>
  );
}
