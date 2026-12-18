import { useId, type RefObject } from "react";

interface UrlFormProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  busy: boolean;
  /** Client-side validation message (for example: the field is empty). */
  error: string | null;
  inputRef: RefObject<HTMLInputElement | null>;
}

export function UrlForm({ value, onChange, onSubmit, busy, error, inputRef }: UrlFormProps) {
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <label htmlFor={inputId} className="block text-base font-semibold text-ink">
        Public page URL
      </label>
      <p id={hintId} className="mt-1.5 max-w-xl text-[15px] leading-relaxed text-muted">
        A public <code className="font-mono text-sm">http</code> or{" "}
        <code className="font-mono text-sm">https</code> address. Private and internal addresses
        are blocked.
      </p>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        <input
          id={inputId}
          ref={inputRef}
          type="url"
          name="url"
          inputMode="url"
          autoComplete="url"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="https://example.com"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          disabled={busy}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${hintId} ${errorId}` : hintId}
          className="h-14 w-full flex-1 rounded-lg border border-ink/25 bg-white px-4 text-lg text-ink shadow-sm placeholder:text-[#6b6a63] disabled:cursor-not-allowed disabled:bg-ink/5 disabled:opacity-70"
        />
        <button
          type="submit"
          disabled={busy}
          className="inline-flex h-14 shrink-0 items-center justify-center gap-2 rounded-lg bg-accent px-7 text-base font-semibold text-white transition-colors hover:bg-accent-strong disabled:cursor-not-allowed disabled:bg-ink/45"
        >
          {busy ? "Scanning…" : "Scan page"}
        </button>
      </div>

      {error ? (
        <p id={errorId} className="mt-2.5 text-[15px] font-medium text-red-900">
          {error}
        </p>
      ) : null}
    </form>
  );
}
