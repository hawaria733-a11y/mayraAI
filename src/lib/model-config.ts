export const PREFERRED_CLOUD_MODEL = "gemini-2.5-flash";
export const CLOUD_MODEL_FALLBACKS = ["gemma-4-E2B-it", "gemma-3-1b-it"];
export const LOCAL_FALLBACK_MODEL = "gemma-2-2b-it-q4f16_1-MLC";
export const CLOUD_PROVIDER_LABEL = "Google AI Studio";
export const LOCAL_PROVIDER_LABEL = "WebLLM";

export function dedupeModelList(models: Array<string | null | undefined>) {
  const seen = new Set<string>();

  return models
    .map((model) => model?.trim())
    .filter((model): model is string => Boolean(model))
    .filter((model) => {
      if (seen.has(model)) {
        return false;
      }

      seen.add(model);
      return true;
    });
}

export function formatModelLabel(model: string) {
  return model
    .replace(/-q\d+f\d+(?:_\d+)?-MLC(?:-\d+k)?$/i, "")
    .replace(/-MLC(?:-\d+k)?$/i, "");
}
