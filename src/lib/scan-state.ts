import type { ScanReport } from "../../shared/types";
import type { ApiError } from "./api";

/** The four states the home page can be in. */
export type ScanState =
  | { status: "idle" }
  | { status: "scanning"; url: string }
  | { status: "error"; url: string; error: ApiError }
  | { status: "done"; report: ScanReport };
