import { CreateMLCEngine, MLCEngine } from "@mlc-ai/web-llm";
import { LOCAL_FALLBACK_MODEL } from "./model-config";

// WebLLM in this repo version does not ship a prebuilt Gemma 4 record yet.
// Use the closest supported Gemma model for the local fallback path.
export const LOCAL_GEMMA_MODEL = LOCAL_FALLBACK_MODEL;
const MOBILE_DEVICE_PATTERN = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i;
const ADAPTER_CHECK_TIMEOUT_MS = 1200;
let blockedLocalFallbackReason: string | null = null;

let engine: MLCEngine | null = null;
let pendingEngine: Promise<MLCEngine> | null = null;

type FallbackCheckResult =
  | { ok: true }
  | { ok: false; reason: string };

export async function canAttemptLocalFallback(): Promise<FallbackCheckResult> {
  if (blockedLocalFallbackReason) {
    return {
      ok: false,
      reason: blockedLocalFallbackReason,
    };
  }

  if (typeof navigator === "undefined") {
    return {
      ok: false,
      reason: "Local fallback is unavailable in this environment.",
    };
  }

  if (MOBILE_DEVICE_PATTERN.test(navigator.userAgent)) {
    return {
      ok: false,
      reason:
        "Cloud reply is unavailable right now, and local fallback is disabled on phones because it is too slow. Please try again in a moment.",
    };
  }

  const webGpuNavigator = navigator as Navigator & {
    gpu?: {
      requestAdapter?: (options?: { powerPreference?: "high-performance" | "low-power" }) => Promise<unknown>;
    };
  };

  if (!webGpuNavigator.gpu?.requestAdapter) {
    return {
      ok: false,
      reason: "This browser does not support the local fallback engine.",
    };
  }

  try {
    const adapter = await Promise.race([
      webGpuNavigator.gpu.requestAdapter({ powerPreference: "high-performance" }),
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), ADAPTER_CHECK_TIMEOUT_MS)),
    ]);

    if (!adapter) {
      return {
        ok: false,
        reason: "No compatible GPU adapter was found for the local fallback engine.",
      };
    }

    return { ok: true };
  } catch {
    return {
      ok: false,
      reason: "WebGPU check failed for the local fallback engine.",
    };
  }
}

export function blockLocalFallback(reason: string) {
  blockedLocalFallbackReason = reason;
  engine = null;
  pendingEngine = null;
}

export async function getWebLLMEngine(
  onProgress?: (progress: number, text: string) => void,
): Promise<MLCEngine> {
  if (engine) {
    return engine;
  }

  if (!pendingEngine) {
    pendingEngine = CreateMLCEngine(LOCAL_GEMMA_MODEL, {
      initProgressCallback: (info) => {
        onProgress?.(info.progress, info.text);
      },
    })
      .then((instance) => {
        engine = instance;
        return instance;
      })
      .finally(() => {
        pendingEngine = null;
      });
  }

  return pendingEngine;
}
