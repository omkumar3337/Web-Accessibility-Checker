import type { Severity } from "../../shared/types";

interface SeverityMeta {
  /** Label shown on badges, headings and summary tiles. */
  label: string;
  /** One-sentence plain-English meaning of the severity. */
  meaning: string;
  /** Badge (light tint, dark text, coloured border) — still readable if backgrounds are not printed. */
  badgeClass: string;
  /** Solid colour bar used to mark the severity group. */
  barClass: string;
}

export const SEVERITY_META: Record<Severity, SeverityMeta> = {
  critical: {
    label: "Critical",
    meaning: "Blocks people from using the page or completing a task.",
    badgeClass: "border-[#991b1b]/50 bg-[#fef2f2] text-[#7f1d1d]",
    barClass: "bg-[#991b1b]",
  },
  serious: {
    label: "Serious",
    meaning: "Makes a task very difficult or impossible for some people.",
    badgeClass: "border-[#9a3412]/50 bg-[#fff7ed] text-[#7c2d12]",
    barClass: "bg-[#9a3412]",
  },
  moderate: {
    label: "Moderate",
    meaning: "Creates real friction or confusion for some people.",
    badgeClass: "border-[#854d0e]/50 bg-[#fefce8] text-[#713f12]",
    barClass: "bg-[#854d0e]",
  },
  minor: {
    label: "Minor",
    meaning: "A small issue that still adds friction.",
    badgeClass: "border-[#475569]/50 bg-[#f1f5f9] text-[#334155]",
    barClass: "bg-[#475569]",
  },
};
