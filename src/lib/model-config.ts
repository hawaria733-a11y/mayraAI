export const PREFERRED_CLOUD_MODEL = "llama-3.1-70b-versatile-groq";
export const CLOUD_MODEL_FALLBACKS = ["gemini-2.5-flash", "gemma-4-E2B-it", "gemma-3-1b-it", "llama3-groq-8b-8192-tool-use-preview"];
export const LOCAL_FALLBACK_MODEL = "gemma-2-2b-it-q4f16_1-MLC";
export const CLOUD_PROVIDER_LABEL = "Groq/Google AI";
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
