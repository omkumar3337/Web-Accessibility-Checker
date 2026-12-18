import { useEffect, useRef, useState } from "react";

type CopyStatus = "idle" | "copied" | "error";

function fallbackCopy(text: string): boolean {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.top = "0";
  area.style.left = "0";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}

/**
 * Copies text to the clipboard and says so (visibly and to screen readers).
 * Falls back to a hidden textarea where the async Clipboard API is unavailable.
 */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [status, setStatus] = useState<CopyStatus>("idle");
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(
    () => () => {
      window.clearTimeout(timerRef.current);
    },
    [],
  );

  async function handleCopy() {
    window.clearTimeout(timerRef.current);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else if (!fallbackCopy(text)) {
        throw new Error("Copy unavailable");
      }
      setStatus("copied");
    } catch {
      setStatus("error");
    }
    timerRef.current = window.setTimeout(() => setStatus("idle"), 3000);
  }

  return (
    <span className="inline-flex items-center gap-2 print:hidden">
      <button
        type="button"
        onClick={() => void handleCopy()}
        className="rounded-md border border-ink/25 bg-white px-2.5 py-1 text-sm font-semibold text-ink transition-colors hover:border-ink/60 hover:bg-paper"
      >
        {status === "copied" ? "Copied" : "Copy"}
        <span className="sr-only"> {label}</span>
      </button>
      <span
        role="status"
        aria-live="polite"
        className={status === "error" ? "text-sm font-medium text-red-900" : "sr-only"}
      >
        {status === "copied"
          ? `${label} copied to clipboard.`
          : status === "error"
            ? "Couldn't copy automatically. Select the text and copy it."
            : ""}
      </span>
    </span>
  );
}
