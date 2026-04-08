import { NextResponse } from "next/server";
import {
  CLOUD_MODEL_FALLBACKS,
  CLOUD_PROVIDER_LABEL,
  PREFERRED_CLOUD_MODEL,
  dedupeModelList,
} from "@/lib/model-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const API_KEY = process.env.GEMINI_API_KEY ?? process.env.GOOGLE_AI_API_KEY;
const REQUEST_TIMEOUT_MS = 12_000;

interface LLMMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

type StreamChunk = {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
    finishReason?: string;
  }>;
  promptFeedback?: {
    blockReason?: string;
  };
};

type ModelAttempt = {
  model: string;
  details: string;
  status?: number;
};

class UpstreamModelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UpstreamModelError";
  }
}

function getPreferredModel() {
  return process.env.MAYRA_CLOUD_MODEL?.trim() || PREFERRED_CLOUD_MODEL;
}

function getCandidateModels() {
  const extraFallbacks = process.env.MAYRA_FALLBACK_MODELS?.split(",") ?? [];

  return dedupeModelList([getPreferredModel(), ...extraFallbacks, ...CLOUD_MODEL_FALLBACKS]);
}

function buildGoogleUrl(model: string) {
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${API_KEY}`;
}

function buildGemmaRequest(messages: LLMMessage[]) {
  const systemMessages = messages
    .filter((message) => message.role === "system")
    .map((message) => message.content.trim())
    .filter(Boolean);

  const contents = messages
    .filter((message) => message.role !== "system")
    .map((message) => ({
      role: message.role === "assistant" ? "model" : "user",
      parts: [{ text: message.content }],
    }));

  return {
    contents,
    systemInstruction: systemMessages.length
      ? {
          parts: [{ text: systemMessages.join("\n\n") }],
        }
      : undefined,
    generationConfig: {
      temperature: 0.05,
      topP: 0.6,
      maxOutputTokens: 320,
    },
  };
}

function extractText(payload: StreamChunk) {
  return (
    payload.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? "")
      .join("") ?? ""
  );
}

function compactDetails(details: string, limit = 200) {
  const normalized = details.replace(/\s+/g, " ").trim();
  if (!normalized) {
    return "No upstream details available.";
  }

  return normalized.length > limit ? `${normalized.slice(0, limit).trimEnd()}...` : normalized;
}

function formatAttemptSummary(attempts: ModelAttempt[]) {
  return attempts
    .map((attempt) => `${attempt.model}${attempt.status ? ` (${attempt.status})` : ""}: ${attempt.details}`)
    .join(" | ");
}

async function tryGoogleModel(model: string, messages: LLMMessage[]) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const upstream = await fetch(buildGoogleUrl(model), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildGemmaRequest(messages)),
      signal: controller.signal,
    });

    return upstream;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function openUpstreamStream(messages: LLMMessage[]) {
  const attempts: ModelAttempt[] = [];

  for (const model of getCandidateModels()) {
    try {
      const upstream = await tryGoogleModel(model, messages);

      if (!upstream.ok) {
        attempts.push({
          model,
          status: upstream.status,
          details: compactDetails(await upstream.text()),
        });
        continue;
      }

      if (!upstream.body) {
        attempts.push({
          model,
          details: "Model responded without a stream body.",
        });
        continue;
      }

      return {
        upstream,
        model,
      };
    } catch (error) {
      attempts.push({
        model,
        details:
          error instanceof Error && error.name === "AbortError"
            ? `Timed out after ${REQUEST_TIMEOUT_MS}ms.`
            : compactDetails(error instanceof Error ? error.message : "Unknown request error."),
      });
    }
  }

  throw new UpstreamModelError(formatAttemptSummary(attempts));
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { messages?: LLMMessage[] };
    const messages = body.messages;

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json({ error: "messages array is required" }, { status: 400 });
    }

    if (!API_KEY) {
      return NextResponse.json(
        {
          error:
            "Missing Gemini API key. Add GEMINI_API_KEY or GOOGLE_AI_API_KEY to .env.local and restart the dev server.",
        },
        { status: 503 },
      );
    }

    const { upstream, model } = await openUpstreamStream(messages);
    const upstreamBody = upstream.body;

    if (!upstreamBody) {
      return NextResponse.json({ error: "Gemma stream body is missing." }, { status: 502 });
    }

    const reader = upstreamBody.getReader();
    const decoder = new TextDecoder();
    const encoder = new TextEncoder();

    let buffer = "";
    let previousText = "";

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const flushEvent = (rawEvent: string) => {
          const event = rawEvent.trim();
          if (!event) return;

          const data = event
            .split("\n")
            .filter((line) => line.startsWith("data:"))
            .map((line) => line.slice(5).trim())
            .join("\n");

          if (!data || data === "[DONE]") {
            return;
          }

          const payload = JSON.parse(data) as StreamChunk;

          if (payload.promptFeedback?.blockReason) {
            throw new Error(`Gemma blocked the request: ${payload.promptFeedback.blockReason}`);
          }

          const fullText = extractText(payload);
          if (!fullText) {
            return;
          }

          const nextChunk = fullText.startsWith(previousText) ? fullText.slice(previousText.length) : fullText;
          previousText = fullText;

          if (nextChunk) {
            controller.enqueue(encoder.encode(nextChunk));
          }
        };

        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");

            let boundaryIndex = buffer.indexOf("\n\n");
            while (boundaryIndex !== -1) {
              const rawEvent = buffer.slice(0, boundaryIndex);
              buffer = buffer.slice(boundaryIndex + 2);
              flushEvent(rawEvent);
              boundaryIndex = buffer.indexOf("\n\n");
            }
          }

          buffer += decoder.decode().replace(/\r\n/g, "\n");
          if (buffer.trim()) {
            flushEvent(buffer);
          }

          controller.close();
        } catch (error) {
          controller.error(error);
        } finally {
          reader.releaseLock();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
        "X-Content-Type-Options": "nosniff",
        "X-Mayra-Model": model,
        "X-Mayra-Provider": CLOUD_PROVIDER_LABEL,
        "X-Mayra-Requested-Model": getPreferredModel(),
      },
    });
  } catch (error) {
    const details = error instanceof Error ? error.message : "Unknown error";
    const status = error instanceof UpstreamModelError ? 503 : 500;
    const errorMessage =
      error instanceof UpstreamModelError ? "Cloud models are unavailable right now." : "Chat route failed";

    return NextResponse.json({ error: errorMessage, details }, { status });
  }
}
