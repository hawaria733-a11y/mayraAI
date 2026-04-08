import { NextResponse } from "next/server";
import Groq from "groq-sdk";

const GROQ_API_KEY = process.env.GROQ_API_KEY;
const client = new Groq({ apiKey: GROQ_API_KEY });

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface LLMMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const messages = body.messages as LLMMessage[];

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json({ error: "messages array is required" }, { status: 400 });
    }

    if (!GROQ_API_KEY) {
      return NextResponse.json(
        { error: "Missing GROQ_API_KEY in .env.local. Get free key at https://console.groq.com/keys" },
        { status: 503 }
      );
    }

    const stream = await client.chat.completions.create({
      model: "llama-3.1-70b-versatile",
      messages,
      temperature: 0.05,
      max_tokens: 320,
      stream: true,
    });

    const encoder = new TextEncoder();
    const streamResponse = new ReadableStream({
      async start(controller) {
        try {
          for await (const chunk of stream) {
            const content = chunk.choices[0]?.delta?.content || "";
            if (content) {
              controller.enqueue(encoder.encode(content));
            }
            if (chunk.choices[0]?.finish_reason) {
              controller.close();
            }
          }
        } catch (error) {
          controller.error(error);
        }
      }
    });

    return new Response(streamResponse, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
        "X-Content-Type-Options": "nosniff",
        "X-Mayra-Model": "llama-3.1-70b-versatile",
        "X-Mayra-Provider": "Groq",
        "X-Mayra-Requested-Model": "llama-3.1-70b-versatile",
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: "Groq route failed", details: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}
