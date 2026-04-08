import { useAppStore, SourceCard } from "../store";
import type { AppModel, ChatMessage as StoreChatMessage } from "../store";
import {
  CLOUD_PROVIDER_LABEL,
  LOCAL_PROVIDER_LABEL,
  PREFERRED_CLOUD_MODEL,
  formatModelLabel,
} from "./model-config";
import { MAYRA_PROMPT } from "./prompt";
import { LOCAL_GEMMA_MODEL, blockLocalFallback, canAttemptLocalFallback, getWebLLMEngine } from "./webllm";

type LLMMessage = Pick<StoreChatMessage, "role" | "content">;

type SearchPayload = {
  success?: boolean;
  answer?: string;
  source?: string;
  error?: string;
};

type ProcessOptions = {
  regenerate?: boolean;
};

type StreamMetadata = {
  modelLabel: string;
  providerLabel: string;
  requestedModelLabel: string | null;
};

const MAX_HISTORY_MESSAGES = 3;
const MAX_HISTORY_CHARS = 480;
const SEARCH_TIMEOUT_MS = 1400;
const CLOUD_RETRY_DELAY_MS = 180;

function getFriendlyErrorMessage(details: string) {
  if (/Missing Gemini API key/i.test(details)) {
    return "Mayra cloud API key is missing on the server.";
  }

  if (/Cloud models are unavailable right now|RESOURCE_EXHAUSTED|quota|429/i.test(details)) {
    return "Mayra cloud is busy right now. Please try again in a moment.";
  }

  if (/503|UNAVAILABLE|overloaded|temporarily unavailable/i.test(details)) {
    return "Mayra cloud is temporarily unavailable right now. Please try again in a moment.";
  }

  if (/A valid external Instance reference no longer exists/i.test(details)) {
    return "Local fallback crashed in this browser, so it has been disabled for speed. Please refresh and try again.";
  }

  if (/WebGPU|GPU adapter|local fallback engine/i.test(details)) {
    return "Local fallback is not available in this browser/device right now.";
  }

  if (/timed out/i.test(details)) {
    return "Mayra cloud request timed out. Please try again.";
  }

  return details;
}

function makeSourceId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function sleep(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function combineFailureMessage(apiErrorMessage: string, fallbackReason?: string) {
  const cloudMessage = getFriendlyErrorMessage(apiErrorMessage);

  if (!fallbackReason) {
    return cloudMessage;
  }

  const fallbackMessage = getFriendlyErrorMessage(fallbackReason);
  if (cloudMessage === fallbackMessage) {
    return cloudMessage;
  }

  return `${cloudMessage} ${fallbackMessage}`;
}

async function fetchSearchResult(endpoint: string, query: string): Promise<SearchPayload | null> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), SEARCH_TIMEOUT_MS);

  try {
    const response = await fetch(`${endpoint}?q=${encodeURIComponent(query)}`, {
      cache: "no-store",
      signal: controller.signal,
    });

    if (!response.ok) {
      return null;
    }

    return (await response.json()) as SearchPayload;
  } catch (error) {
    console.error(`Search request failed for ${endpoint}`, error);
    return null;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

async function fetchWiki(query: string) {
  const payload = await fetchSearchResult("/api/wikipedia", query);
  if (payload?.success && payload.answer) {
    return { answer: payload.answer, source: payload.source ?? "https://en.wikipedia.org" };
  }
  return null;
}

async function fetchDDG(query: string) {
  const payload = await fetchSearchResult("/api/duckduckgo", query);
  if (payload?.success && payload.answer) {
    return { answer: payload.answer, source: payload.source ?? "https://duckduckgo.com" };
  }
  return null;
}

function shouldUseWebSearch(userMessage: string) {
  const lowerMessage = userMessage.toLowerCase();
  const explicitSearch = /\b(wikipedia|duckduckgo|search|search online|search web|look up|lookup)\b/.test(
    lowerMessage,
  );
  const hardRealtime = /\b(latest|breaking|live|right now|current|recent)\b/.test(lowerMessage);
  const realtimeTopic = /\b(news|price|weather|score|stock|forecast)\b/.test(lowerMessage);

  return explicitSearch || realtimeTopic || (hardRealtime && /\b(news|price|weather|score|update)\b/.test(lowerMessage));
}

function trimHistoryContent(content: string) {
  const normalized = content.replace(/\s+/g, " ").trim();
  if (normalized.length <= MAX_HISTORY_CHARS) {
    return normalized;
  }

  return `...${normalized.slice(-MAX_HISTORY_CHARS)}`;
}

function getInstantReply(userMessage: string) {
  const normalized = userMessage.toLowerCase().trim();

  const creatorPatterns = [
    /who (created|made|built|developed) you/,
    /who made you/,
    /who made u/,
    /who build you/,
    /who built you/,
    /who is your creator/,
    /who is your developer/,
    /tumh(e|ei)? kisne banaya/,
    /tumhara creator/,
    /tumhara developer/,
    /kisne banaya/,
    /\bcreator\b/,
    /\bdeveloper\b/,
  ];

  if (creatorPatterns.some((pattern) => pattern.test(normalized))) {
    return "Mujhe Aryan Sir ne banaya hai.";
  }

  if (/\b(your name|who are you|tum kaun ho|what is your name)\b/.test(normalized)) {
    return "Main Mayra AI hoon.";
  }

  return null;
}

function buildLLMMessages(userMessage: string, historyMessages: LLMMessage[], synthesizedContext: string) {
  const messages: LLMMessage[] = [{ role: "system", content: MAYRA_PROMPT }];

  if (synthesizedContext) {
    messages.push({
      role: "system",
      content:
        `Fresh live context from DuckDuckGo and Wikipedia:\n${synthesizedContext}\n\n` +
        "Use these live notes when they help, and mention uncertainty instead of guessing.",
    });
  }

  messages.push(
    ...historyMessages.slice(-MAX_HISTORY_MESSAGES).map((message) => ({
      ...message,
      content: trimHistoryContent(message.content),
    })),
  );
  messages.push({ role: "user", content: userMessage });

  return messages;
}

async function readTextStream(
  response: Response,
  onChunk: (chunkText: string) => void,
): Promise<string> {
  if (!response.ok) {
    const details = await response.text();
    let parsedDetails = "";

    try {
      const payload = JSON.parse(details) as { error?: string; details?: string };
      parsedDetails =
        [payload.error, payload.details].filter(Boolean).join(": ") ||
        `Chat route failed with status ${response.status}`;
    } catch {}

    throw new Error(parsedDetails || details || `Chat route failed with status ${response.status}`);
  }

  if (!response.body) {
    throw new Error("Streaming is not available in this browser.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let fullText = "";
  let pendingChunk = "";
  let frameId: number | null = null;

  const flushChunk = () => {
    frameId = null;
    if (!pendingChunk) {
      return;
    }

    onChunk(pendingChunk);
    pendingChunk = "";
  };

  const queueChunk = (chunkText: string) => {
    pendingChunk += chunkText;
    if (frameId === null) {
      frameId = window.requestAnimationFrame(flushChunk);
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    const chunk = decoder.decode(value, { stream: true });
    if (!chunk) continue;

    fullText += chunk;
    queueChunk(chunk);
  }

  const tail = decoder.decode();
  if (tail) {
    fullText += tail;
    queueChunk(tail);
  }

  if (frameId !== null) {
    window.cancelAnimationFrame(frameId);
    flushChunk();
  }

  const trimmed = fullText.trim();
  if (!trimmed) {
    throw new Error("Cloud route returned an empty response.");
  }

  return trimmed;
}

async function streamGemmaApi(
  llmMessages: LLMMessage[],
  onChunk: (chunkText: string) => void,
  onMetadata?: (metadata: StreamMetadata) => void,
): Promise<{ content: string; model: AppModel; metadata: StreamMetadata }> {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: llmMessages }),
  });

  const metadata: StreamMetadata = {
    modelLabel: formatModelLabel(response.headers.get("X-Mayra-Model") ?? PREFERRED_CLOUD_MODEL),
    providerLabel: response.headers.get("X-Mayra-Provider") ?? CLOUD_PROVIDER_LABEL,
    requestedModelLabel: formatModelLabel(
      response.headers.get("X-Mayra-Requested-Model") ?? PREFERRED_CLOUD_MODEL,
    ),
  };

  onMetadata?.(metadata);
  const content = await readTextStream(response, onChunk);
  return {
    content,
    model: "MAYRA_CLOUD",
    metadata,
  };
}

async function streamLocalGemma(
  llmMessages: LLMMessage[],
  onChunk: (chunkText: string) => void,
): Promise<{ content: string; model: AppModel; metadata: StreamMetadata }> {
  const store = useAppStore.getState();

  try {
    const engine = await getWebLLMEngine((progress, text) => {
      store.setStatusLabel(`Loading local fallback ${Math.round(progress * 100)}%`);
      if (text) {
        console.info(text);
      }
    });

    store.setStatusLabel("Running local Gemma fallback...");

    const chunks = await engine.chat.completions.create({
      messages: llmMessages,
      temperature: 0.2,
      stream: true,
      stream_options: { include_usage: true },
    });

    let fullText = "";
    for await (const chunk of chunks) {
      const delta = chunk.choices[0]?.delta.content;
      if (!delta) continue;
      fullText += delta;
      onChunk(delta);
    }

    return {
      content: (await engine.getMessage()) || fullText.trim(),
      model: "MAYRA_LOCAL",
      metadata: {
        modelLabel: formatModelLabel(LOCAL_GEMMA_MODEL),
        providerLabel: LOCAL_PROVIDER_LABEL,
        requestedModelLabel: null,
      },
    };
  } catch (error) {
    const details = error instanceof Error ? error.message : "Local fallback failed unexpectedly.";

    if (/A valid external Instance reference no longer exists|WebGPU|GPU adapter/i.test(details)) {
      blockLocalFallback("Local fallback is disabled in this browser because the GPU engine failed.");
    }

    throw new Error(getFriendlyErrorMessage(details));
  }
}

function getRegenerateContext(messages: StoreChatMessage[], userMessage: string) {
  const lastUserIndex = [...messages].map((message) => message.role).lastIndexOf("user");

  if (lastUserIndex === -1) {
    return null;
  }

  const assistantMessage = messages.slice(lastUserIndex + 1).find((message) => message.role === "assistant");
  const historyMessages = messages.slice(0, lastUserIndex).map(({ role, content }) => ({ role, content }));

  return {
    assistantMessageId: assistantMessage?.id,
    historyMessages,
    userMessage: messages[lastUserIndex]?.content ?? userMessage,
  };
}

export async function processUserMessage(userMessage: string, options: ProcessOptions = {}) {
  const store = useAppStore.getState();

  if (!store.activeConversationId) {
    store.createConversation();
  }

  const currentMessages = useAppStore.getState().getMessages();
  const regenerateContext = options.regenerate ? getRegenerateContext(currentMessages, userMessage) : null;

  const historyMessages: LLMMessage[] = regenerateContext
    ? regenerateContext.historyMessages
    : currentMessages.map(({ role, content }) => ({ role, content }));

  const promptText = regenerateContext?.userMessage ?? userMessage.trim();
  if (!promptText) {
    return;
  }

  let assistantMessageId = regenerateContext?.assistantMessageId;

  if (!options.regenerate) {
    store.addMessage({ role: "user", content: promptText });
  }

  if (!assistantMessageId) {
    assistantMessageId = store.addMessage({
      role: "assistant",
      content: "",
      sources: [],
    });
  } else {

    const existingMessage = currentMessages.find((m) => m.id === assistantMessageId);
    store.updateMessage(assistantMessageId, { 
      content: "", 
      sources: existingMessage?.sources || [] 
    });
  }
  store.setLatencyMS(null);
  store.setFirstTokenMS(null);
  store.setIsSearching(false);
  store.setIsThinking(false);
  store.setStatusLabel(null);
  store.setActiveModel("MAYRA_CLOUD");
  store.setActiveProviderLabel(CLOUD_PROVIDER_LABEL);
  store.setActiveModelLabel(formatModelLabel(PREFERRED_CLOUD_MODEL));
  store.setRequestedModelLabel(formatModelLabel(PREFERRED_CLOUD_MODEL));

  let synthesizedContext = "";
  const extractedSources: SourceCard[] = [];
  const instantReply = getInstantReply(promptText);

  if (instantReply) {
    store.setLatencyMS(1);
    store.setFirstTokenMS(1);
    store.setActiveModel("MAYRA_CLOUD");
    store.updateMessage(assistantMessageId, {
      content: instantReply,
      sources: [],
    });
    return;
  }

  try {
    if (shouldUseWebSearch(promptText)) {
      store.setIsSearching(true);
      store.setStatusLabel("Checking live sources only when needed...");

      const [wikiResult, ddgResult] = await Promise.all([fetchWiki(promptText), fetchDDG(promptText)]);

      if (wikiResult?.answer) {
        synthesizedContext += `\n[WIKIPEDIA]\n${wikiResult.answer}\nSource: ${wikiResult.source}\n`;
        extractedSources.push({
          id: makeSourceId("wiki"),
          sourceType: "WIKIPEDIA",
          title: "Wikipedia",
          url: wikiResult.source,
          snippet: wikiResult.answer.slice(0, 140),
        });
      }

      if (ddgResult?.answer) {
        synthesizedContext += `\n[DUCKDUCKGO]\n${ddgResult.answer}\nSource: ${ddgResult.source}\n`;
        extractedSources.push({
          id: makeSourceId("ddg"),
          sourceType: "DUCKDUCKGO",
          title: "DuckDuckGo",
          url: ddgResult.source,
          snippet: ddgResult.answer.slice(0, 140),
        });
      }

      store.updateMessage(assistantMessageId, { sources: extractedSources });
    }

    store.setIsSearching(false);
    store.setIsThinking(true);
    store.setStatusLabel("Generating a fast answer...");

    const llmMessages = buildLLMMessages(promptText, historyMessages, synthesizedContext);
    const startTime = performance.now();
    let firstTokenCaptured = false;
    let receivedAnyChunk = false;

    const handleChunk = (chunkText: string) => {
      if (!firstTokenCaptured && chunkText.trim()) {
        firstTokenCaptured = true;
        store.setFirstTokenMS(Math.max(1, Math.round(performance.now() - startTime)));
        store.setStatusLabel("Reply streaming...");
      }

      if (chunkText) {
        receivedAnyChunk = true;
      }

      useAppStore.getState().appendMessageContent(assistantMessageId, chunkText, extractedSources);
    };

    let result: { content: string; model: AppModel; metadata: StreamMetadata } | null = null;

    try {
      result = await streamGemmaApi(llmMessages, handleChunk, (metadata) => {
        store.setActiveModel("MAYRA_CLOUD");
        store.setActiveProviderLabel(metadata.providerLabel);
        store.setActiveModelLabel(metadata.modelLabel);
        store.setRequestedModelLabel(metadata.requestedModelLabel);
      });
    } catch (apiError) {
      let apiErrorMessage =
        apiError instanceof Error ? apiError.message : "Cloud model request failed unexpectedly.";

      if (!receivedAnyChunk) {
        store.setStatusLabel("Cloud retrying once...");

        try {
          await sleep(CLOUD_RETRY_DELAY_MS);
          result = await streamGemmaApi(llmMessages, handleChunk, (metadata) => {
            store.setActiveModel("MAYRA_CLOUD");
            store.setActiveProviderLabel(metadata.providerLabel);
            store.setActiveModelLabel(metadata.modelLabel);
            store.setRequestedModelLabel(metadata.requestedModelLabel);
          });
        } catch (retryError) {
          apiErrorMessage =
            retryError instanceof Error ? retryError.message : "Cloud model retry failed unexpectedly.";
        }
      }

      if (result) {
        const latency = Math.round(performance.now() - startTime);
        store.setLatencyMS(latency);
        store.setActiveModel(result.model);
        store.setActiveProviderLabel(result.metadata.providerLabel);
        store.setActiveModelLabel(result.metadata.modelLabel);
        store.setRequestedModelLabel(result.metadata.requestedModelLabel);
        store.updateMessage(assistantMessageId, {
          content: result.content || "Mayra could not generate a response just now.",
          sources: extractedSources,
        });
        return;
      }

      const keyMissing = /Missing Gemini API key/i.test(apiErrorMessage);
      const fallbackCheck = keyMissing
        ? {
            ok: false as const,
            reason:
              "Cloud API key is missing on the server, and local fallback is disabled on this device for speed.",
          }
        : await canAttemptLocalFallback();

      if (!fallbackCheck.ok) {
        throw new Error(combineFailureMessage(apiErrorMessage, fallbackCheck.reason));
      }

      console.warn("Gemma API unavailable, trying local WebLLM fallback.", apiError);
      store.setStatusLabel("Cloud unavailable. Starting local fallback...");
      result = await streamLocalGemma(llmMessages, handleChunk);
    }

    if (!result) {
      throw new Error("Mayra could not generate a response just now.");
    }

    const latency = Math.round(performance.now() - startTime);
    store.setLatencyMS(latency);
    store.setActiveModel(result.model);
    store.setActiveProviderLabel(result.metadata.providerLabel);
    store.setActiveModelLabel(result.metadata.modelLabel);
    store.setRequestedModelLabel(result.metadata.requestedModelLabel);
    store.updateMessage(assistantMessageId, {
      content: result.content || "Mayra could not generate a response just now.",
      sources: extractedSources,
    });
  } catch (error) {
    console.error("Failed to process chat message", error);
    const details = getFriendlyErrorMessage(error instanceof Error ? error.message : "Unknown error");

    store.updateMessage(assistantMessageId, {
      content: `Mayra could not complete that request right now.\n\nDetails: ${details}`,
      sources: extractedSources,
    });
  } finally {
    store.setIsSearching(false);
    store.setIsThinking(false);
    store.setStatusLabel(null);
  }
}
