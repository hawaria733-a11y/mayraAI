import { CreateMLCEngine, MLCEngine } from "@mlc-ai/web-llm";
import { LOCAL_FALLBACK_MODEL } from "./model-config";

// WebLLM in this repo version does not ship a prebuilt Gemma 4 record yet.
// Use the closest supported Gemma model for the local fallback path.
export const LOCAL_GEMMA_MODEL = LOCAL_FALLBACK_MODEL;

let engine: MLCEngine | null = null;
let pendingEngine: Promise<MLCEngine> | null = null;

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
