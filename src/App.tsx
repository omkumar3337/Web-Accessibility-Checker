import { useRef, useState } from "react";
import { Disclaimer } from "./components/Disclaimer";
import { ResultsReport } from "./components/ResultsReport";
import { ScanStatus } from "./components/ScanStatus";
import { UrlForm } from "./components/UrlForm";
import { ApiError, scanUrl } from "./lib/api";
import type { ScanState } from "./lib/scan-state";

const FEATURES = [
  {
    number: "01",
    title: "Grouped by severity",
    body: "Critical, serious, moderate and minor. Every problem says how many elements failed and shows the worst examples.",
  },
  {
    number: "02",
    title: "Plain-English explanations",
    body: "What is wrong, who it affects, the failing element, and a code sample that shows the fix.",
  },
  {
    number: "03",
    title: "A report you can send",
    body: "Save a PDF for your client straight from the browser. No account, no database, nothing to install.",
  },
];

const MAX_URL_LENGTH = 2048;

export default function App() {
  const [input, setInput] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);
  const [state, setState] = useState<ScanState>({ status: "idle" });
  const inputRef = useRef<HTMLInputElement>(null);
  const busy = state.status === "scanning";

  async function handleSubmit() {
    if (busy) return;

    const url = input.trim();
    if (!url) {
      setInputError("Enter the address of the page you want to scan.");
      inputRef.current?.focus();
      return;
    }
    if (url.length > MAX_URL_LENGTH) {
      setInputError("That URL is too long. Use a link to the specific page.");
      inputRef.current?.focus();
      return;
    }

    setInputError(null);
    setState({ status: "scanning", url });
    try {
      const report = await scanUrl(url);
      setState({ status: "done", report });
    } catch (error) {
      const apiError =
        error instanceof ApiError
          ? error
          : new ApiError("internal", "Something went wrong while scanning. Please try again.");
      setState({ status: "error", url, error: apiError });
    }
  }

  return (
    <div className="flex min-h-screen flex-col print:block print:min-h-0">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-ink focus:px-4 focus:py-2 focus:text-white print:hidden"
      >
        Skip to main content
      </a>

      <header className="border-b border-line print:hidden">
        <div className="mx-auto flex max-w-5xl items-center gap-2.5 px-5 py-4 sm:px-8">
          <svg viewBox="0 0 32 32" className="h-7 w-7 shrink-0" aria-hidden="true">
            <rect width="32" height="32" rx="7" fill="#1e3a8a" />
            <path
              d="M8 16.5l5.2 5.2L24 10.5"
              fill="none"
              stroke="#ffffff"
              strokeWidth="3.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="text-[17px] font-semibold tracking-tight">AccessCheck</span>
          <span className="ml-auto text-sm text-muted">Free · No account needed</span>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="flex-1 focus-visible:outline-none">
        <section
          aria-labelledby="hero-heading"
          className="mx-auto max-w-5xl px-5 pb-14 pt-12 sm:px-8 sm:pt-20 print:max-w-none print:p-0"
        >
          <div className="print:hidden">
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-accent">
              Automated accessibility screening
            </p>
            <h1
              id="hero-heading"
              className="mt-4 max-w-3xl font-display text-[2.5rem] leading-[1.06] tracking-tight sm:text-6xl"
            >
              Find accessibility problems on any public page.
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted">
              Paste a URL. We open the page in a real browser, run axe-core, and list what failed
              &mdash; grouped by severity, with who each problem affects and a fix you can copy.
            </p>

            <div className="mt-9 rounded-2xl border border-line bg-white p-5 shadow-sm sm:p-8">
              <UrlForm
                value={input}
                onChange={(value) => {
                  setInput(value);
                  if (inputError) setInputError(null);
                }}
                onSubmit={handleSubmit}
                busy={busy}
                error={inputError}
                inputRef={inputRef}
              />
              <ScanStatus state={state} />
            </div>

            <Disclaimer className="mt-6" />
          </div>

          {state.status === "done" ? <ResultsReport report={state.report} /> : null}
        </section>

        <section
          aria-labelledby="features-heading"
          className="border-t border-line bg-white/60 print:hidden"
        >
          <div className="mx-auto max-w-5xl px-5 py-14 sm:px-8">
            <h2 id="features-heading" className="font-mono text-xs uppercase tracking-[0.18em] text-muted">
              What you get
            </h2>
            <ul className="mt-7 grid gap-9 sm:grid-cols-3 sm:gap-8">
              {FEATURES.map((feature) => (
                <li key={feature.number} className="border-t-2 border-ink pt-4">
                  <p className="font-mono text-xs text-accent">{feature.number}</p>
                  <h3 className="mt-2 text-lg font-semibold tracking-tight">{feature.title}</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-muted">{feature.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <footer className="border-t border-line print:hidden">
        <div className="mx-auto max-w-5xl space-y-1.5 px-5 py-7 text-sm leading-relaxed text-muted sm:px-8">
          <p>
            Checks run with axe-core in a real browser on Cloudflare&rsquo;s network. Scanned pages
            are not stored; results are cached for an hour so repeat scans cost nothing.
          </p>
          <p>
            Scans are rate limited to keep this free. Each scan uses a few seconds of the
            limited daily browser time.
          </p>
        </div>
      </footer>
    </div>
  );
}
