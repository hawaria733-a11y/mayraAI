# Mayra AI

A full chatbot website built with Next.js 16, a ChatGPT-style interface, and realtime streaming responses powered by `gemma-3-1b-it`.

## Features

- ChatGPT-inspired chat layout with sidebar conversation history
- Streaming replies from the `/api/chat` route
- Mayra AI branding with Gemma 3 1B cloud route and local WebLLM fallback
- Optional live context from DuckDuckGo and Wikipedia
- Responsive UI for desktop and mobile

## Environment

Create `.env.local` and add either of these:

```bash
GEMINI_API_KEY=your_key_here
# or
GOOGLE_AI_API_KEY=your_key_here
```

If no API key is available, the app will try to use a local WebLLM Gemma fallback model in a WebGPU-supported browser.

## Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Verification

```bash
npm run lint
npm run build
```
