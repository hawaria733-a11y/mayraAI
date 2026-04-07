"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowDown,
  Bot,
  Check,
  Copy,
  Menu,
  MessageSquare,
  Plus,
  RefreshCcw,
  Search,
  SendHorizonal,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { processUserMessage } from "../lib/synthesis";
import { useAppStore, SourceCard } from "../store";

function ThinkingPreview() {
  const store = useAppStore();
  const [elapsedMS, setElapsedMS] = useState(0);
  const busy = store.isSearching || store.isThinking;

  const phases = store.isSearching
    ? ["Reading your prompt", "Checking live sources", "Preparing fast reply"]
    : ["Reading your prompt", "Preparing reply", "Streaming to chat"];

  const phaseIndex = Math.floor(elapsedMS / 760) % phases.length;
  const elapsedLabel = elapsedMS >= 1000 ? `${(elapsedMS / 1000).toFixed(1)}s` : `${elapsedMS}ms`;
  const activePhase = phases[phaseIndex];

  useEffect(() => {
    let resetFrame = 0;

    if (!busy) {
      resetFrame = window.requestAnimationFrame(() => setElapsedMS(0));
      return () => window.cancelAnimationFrame(resetFrame);
    }

    resetFrame = window.requestAnimationFrame(() => setElapsedMS(0));
    const startedAt = performance.now();
    const interval = window.setInterval(() => {
      setElapsedMS(Math.round(performance.now() - startedAt));
    }, 180);

    return () => {
      window.cancelAnimationFrame(resetFrame);
      window.clearInterval(interval);
    };
  }, [busy, store.isSearching]);

  return (
    <div className="rounded-[28px] border border-app-line bg-app-surface/90 p-4 shadow-[0_18px_45px_rgba(0,0,0,0.2)] backdrop-blur-xl sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-app-accent-soft text-app-accent">
            <Sparkles size={16} className="thinking-orbit" />
          </div>
          <div>
            <p className="text-sm font-semibold text-app-text">Mayra deep thinking</p>
            <p className="text-xs text-app-muted">
              {store.statusLabel ?? "Reasoning fast while keeping the answer compact."}
            </p>
          </div>
        </div>
        <div className="rounded-full border border-app-line bg-app-surface-strong/80 px-3 py-1 text-[11px] font-medium text-app-muted">
          {store.isSearching ? "Live search" : "Deep mode"}
        </div>
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="space-y-2.5">
          {phases.map((phase, index) => {
            const isActive = index === phaseIndex;
            const isComplete = index < phaseIndex;

            return (
              <div
                key={phase}
                className={`flex items-center gap-3 rounded-2xl border px-3 py-2.5 transition ${
                  isActive
                    ? "border-app-accent/40 bg-app-accent-soft/60"
                    : isComplete
                      ? "border-app-line bg-app-surface-strong/70"
                      : "border-app-line/70 bg-transparent"
                }`}
              >
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    isActive ? "bg-app-accent thinking-pulse" : isComplete ? "bg-app-accent/60" : "bg-app-line"
                  }`}
                />
                <span className={`text-sm ${isActive ? "text-app-text" : "text-app-muted"}`}>{phase}</span>
              </div>
            );
          })}
        </div>

        <div className="rounded-[24px] border border-app-line bg-app-surface-strong/75 p-3.5">
          <div className="flex items-center justify-between gap-2 text-[11px] uppercase tracking-[0.18em] text-app-muted">
            <span>Reasoning canvas</span>
            <span>{elapsedLabel}</span>
          </div>
          <div className="mt-4 flex items-end gap-1.5">
            {Array.from({ length: 8 }).map((_, index) => (
              <span
                key={index}
                className="thinking-bar"
                style={{
                  animationDelay: `${index * 0.1}s`,
                  height: `${26 + ((index % 5) + 1) * 7}px`,
                }}
              />
            ))}
          </div>
          <div className="mt-4 rounded-2xl border border-app-line/80 bg-app-bg/25 px-3 py-2.5 text-xs text-app-muted">
            <div className="flex items-center justify-between gap-3">
              <span>Current lane</span>
              <span className="text-app-text">{activePhase}</span>
            </div>
            <div className="mt-2 flex items-center justify-between gap-3">
              <span>Requested model</span>
              <span className="text-app-text">{store.requestedModelLabel ?? store.activeModelLabel}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2 text-[11px] text-app-muted">
        <div className="rounded-full border border-app-line bg-app-surface-strong/80 px-3 py-1.5">{elapsedLabel} elapsed</div>
        {store.firstTokenMS ? (
          <div className="rounded-full border border-app-line bg-app-surface-strong/80 px-3 py-1.5">
            {store.firstTokenMS}ms first token
          </div>
        ) : null}
        <div className="rounded-full border border-app-line bg-app-surface-strong/80 px-3 py-1.5">
          {store.activeProviderLabel}
        </div>
      </div>
    </div>
  );
}

function ModelBadge() {
  const store = useAppStore();
  const isLocal = store.activeModel === "MAYRA_LOCAL";
  const isFallback = Boolean(
    !isLocal && store.requestedModelLabel && store.activeModelLabel !== store.requestedModelLabel,
  );

  return (
    <div className="flex max-w-full flex-wrap items-center gap-2 rounded-[20px] border border-app-line bg-app-surface/80 px-2.5 py-1.5 text-[10px] font-medium text-app-muted backdrop-blur sm:px-3 sm:text-[11px]">
      <span className="h-2 w-2 rounded-full bg-app-accent shadow-[0_0_12px_rgba(116,255,193,0.65)]" />
      <span>{isLocal ? "Mayra Local" : "Mayra Cloud"}</span>
      <span className="text-app-text/90">{store.activeModelLabel}</span>
      <span className="text-app-muted/70">{store.activeProviderLabel}</span>
      {!isLocal ? (
        <span className="rounded-full border border-app-line bg-app-surface-strong/80 px-2 py-0.5 text-[10px]">
          {isFallback ? "fallback active" : "preferred"}
        </span>
      ) : null}
      {store.firstTokenMS ? <span className="text-app-muted/70">{store.firstTokenMS}ms first</span> : null}
      {store.latencyMS ? <span className="text-app-muted/70">{store.latencyMS}ms full</span> : null}
    </div>
  );
}

function Sidebar() {
  const store = useAppStore();

  return (
    <>
      <AnimatePresence>
        {store.sidebarOpen ? (
          <motion.button
            type="button"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-30 bg-black/60 md:hidden"
            onClick={() => store.setSidebarOpen(false)}
          />
        ) : null}
      </AnimatePresence>

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex min-h-0 w-[86vw] max-w-[320px] flex-col border-r border-app-line bg-app-sidebar/92 px-3 py-4 backdrop-blur-xl transition-transform duration-300 md:static md:w-[290px] md:max-w-none md:translate-x-0 ${
          store.sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <button
          type="button"
          onClick={() => {
            store.createConversation();
            store.setSidebarOpen(false);
          }}
          className="flex items-center justify-center gap-2 rounded-2xl border border-app-line bg-app-surface px-4 py-3 text-sm font-semibold text-app-text transition hover:border-app-accent/35 hover:bg-app-surface-strong"
        >
          <Plus size={16} />
          <span>New chat</span>
        </button>

        <div className="mt-4 flex-1 overflow-y-auto pr-1">
          <div className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-app-muted">
            Conversations
          </div>

          <div className="space-y-1">
            {store.conversations.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-app-line bg-app-surface/55 p-4 text-sm leading-6 text-app-muted">
                Start a new Mayra AI chat and your recent conversations will show up here.
              </div>
            ) : null}

            {store.conversations.map((conversation) => {
              const isActive = conversation.id === store.activeConversationId;

              return (
                <button
                  key={conversation.id}
                  type="button"
                  onClick={() => {
                    store.setActiveConversation(conversation.id);
                    store.setSidebarOpen(false);
                  }}
                  className={`group flex w-full items-center gap-3 rounded-2xl border px-3 py-3 text-left transition ${
                    isActive
                      ? "border-app-accent/35 bg-app-surface-strong text-app-text shadow-[0_12px_30px_rgba(0,0,0,0.16)]"
                      : "border-transparent bg-transparent text-app-muted hover:border-app-line hover:bg-app-surface"
                  }`}
                >
                  <MessageSquare size={16} className="shrink-0" />
                  <span className="flex-1 truncate text-sm">{conversation.title}</span>
                  <Trash2
                    size={15}
                    className="shrink-0 opacity-0 transition group-hover:opacity-60 hover:!opacity-100"
                    onClick={(event) => {
                      event.stopPropagation();
                      store.deleteConversation(conversation.id);
                    }}
                  />
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-4 rounded-3xl border border-app-line bg-app-surface p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-app-accent-soft text-app-accent">
              <Bot size={18} />
            </div>
            <div>
              <p className="text-sm font-semibold text-app-text">Mayra AI</p>
              <p className="text-xs text-app-muted">Gemma 4 preferred, created by Aryan Sir</p>
            </div>
          </div>
          <div className="mt-4">
            <ModelBadge />
          </div>
        </div>
      </aside>
    </>
  );
}

function SourceCards({ sources }: { sources: SourceCard[] }) {
  if (!sources.length) {
    return null;
  }

  return (
    <div className="mt-4 flex flex-wrap gap-2">
      {sources.map((source) => (
        <a
          key={source.id}
          href={source.url}
          target="_blank"
          rel="noreferrer"
          className="group flex max-w-full items-start gap-3 rounded-2xl border border-app-line bg-app-surface px-3 py-3 text-left transition hover:border-app-accent/35 hover:bg-app-surface-strong"
        >
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-app-accent-soft text-app-accent">
            {source.sourceType === "WIKIPEDIA" ? <Sparkles size={15} /> : <Search size={15} />}
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-medium text-app-text">{source.title}</div>
            <div className="mt-1 line-clamp-2 text-xs leading-5 text-app-muted">{source.snippet}</div>
          </div>
        </a>
      ))}
    </div>
  );
}

function MessageBubble({
  message,
  isLastAssistant,
  onRegenerate,
}: {
  message: {
    id: string;
    role: string;
    content: string;
    sources?: SourceCard[];
  };
  isLastAssistant: boolean;
  onRegenerate: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === "user";
  const store = useAppStore();

  async function handleCopy() {
    await navigator.clipboard.writeText(message.content);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className={isUser ? "px-3 sm:px-4 md:px-6" : "border-t border-app-line/70 px-3 sm:px-4 md:px-6"}
    >
      <div className={`mx-auto max-w-4xl py-5 md:py-7 ${isUser ? "flex justify-end" : "flex items-start gap-3 md:gap-4"}`}>
        {!isUser ? (
          <div className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-app-accent-soft text-app-accent shadow-[0_12px_30px_rgba(116,255,193,0.12)] md:h-10 md:w-10">
            <Bot size={17} />
          </div>
        ) : null}

        <div className={isUser ? "max-w-[92%] sm:max-w-[85%]" : "min-w-0 flex-1"}>
          {!isUser ? (
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-app-text">
              <span>Mayra</span>
              <span className="text-app-muted">assistant</span>
            </div>
          ) : null}

          <div
            className={
              isUser
                ? "rounded-[24px] rounded-br-lg bg-app-user px-4 py-3.5 text-[14px] leading-6 text-app-text shadow-[0_14px_32px_rgba(13,18,16,0.34)] sm:px-5 sm:py-4 sm:text-[15px] sm:leading-7"
                : "text-[14px] leading-6 text-app-text sm:text-[15px] sm:leading-7"
            }
          >
            {message.content ? (
              <div className="whitespace-pre-wrap break-words">{message.content}</div>
            ) : !isUser && (store.isThinking || store.isSearching) ? (
              <ThinkingPreview />
            ) : (
              <div className="whitespace-pre-wrap break-words">...</div>
            )}
          </div>

          {!isUser ? <SourceCards sources={message.sources ?? []} /> : null}

          {!isUser && message.content ? (
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-2 rounded-full border border-app-line bg-app-surface px-3 py-1.5 text-xs text-app-muted transition hover:border-app-accent/35 hover:text-app-text"
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
                <span>{copied ? "Copied" : "Copy"}</span>
              </button>

              {isLastAssistant ? (
                <button
                  type="button"
                  onClick={onRegenerate}
                  className="inline-flex items-center gap-2 rounded-full border border-app-line bg-app-surface px-3 py-1.5 text-xs text-app-muted transition hover:border-app-accent/35 hover:text-app-text"
                >
                  <RefreshCcw size={13} />
                  <span>Regenerate</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </motion.div>
  );
}

function EmptyState({ onSuggestion }: { onSuggestion: (value: string) => void }) {
  const suggestions = [
    "Create a modern landing page for a SaaS startup",
    "Explain quantum computing in simple Hinglish",
    "Latest AI news today",
    "Write a Python script to rename files safely",
  ];

  return (
    <div className="flex flex-1 items-center justify-center px-4 pb-12 pt-10 sm:pt-16">
      <div className="w-full max-w-3xl text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-[24px] border border-app-line bg-app-surface shadow-[0_24px_60px_rgba(0,0,0,0.18)] sm:h-20 sm:w-20 sm:rounded-[28px]">
          <Bot size={30} className="text-app-accent sm:h-[34px] sm:w-[34px]" />
        </div>

        <h1 className="mt-6 text-3xl font-semibold tracking-tight text-app-text sm:mt-8 sm:text-4xl md:text-[3.3rem]">
          How can Mayra help you today?
        </h1>
        <p className="mx-auto mt-3 max-w-2xl text-sm leading-6 text-app-muted sm:mt-4 sm:text-base sm:leading-7">
          Ultra-fast Mayra AI chat with Gemma 4 preference, deep-thinking animation, and a custom assistant built by Aryan Sir.
        </p>

        <div className="mt-10 grid gap-3 text-left md:grid-cols-2">
          {suggestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => onSuggestion(suggestion)}
              className="rounded-3xl border border-app-line bg-app-surface px-5 py-4 text-sm leading-6 text-app-text transition hover:-translate-y-0.5 hover:border-app-accent/35 hover:bg-app-surface-strong"
            >
              {suggestion}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function StatusStrip() {
  const store = useAppStore();
  const visible = store.isSearching || store.isThinking || store.statusLabel;

  if (!visible) {
    return null;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      className="px-3 sm:px-4 md:px-6"
    >
      <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-3 py-3 text-sm text-app-muted">
        <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-app-accent-soft text-app-accent">
          {store.isSearching ? <Search size={15} /> : <Sparkles size={15} />}
        </div>
        <div className="min-w-0 flex-1">
          {store.statusLabel ?? (store.isSearching ? "Searching the web..." : "Mayra is reasoning...")}
        </div>
        <div className="rounded-full border border-app-line bg-app-surface px-3 py-1 text-xs">{store.activeModelLabel}</div>
        {store.firstTokenMS ? (
          <div className="rounded-full border border-app-line bg-app-surface px-3 py-1 text-xs">
            {store.firstTokenMS}ms first token
          </div>
        ) : null}
      </div>
    </motion.div>
  );
}

export default function ChatUI() {
  const store = useAppStore();
  const [input, setInput] = useState("");
  const [showScrollButton, setShowScrollButton] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const autoScrollRef = useRef(true);

  const messages = store.getMessages();
  const lastMessage = messages[messages.length - 1];
  const shouldShowScrollButton = messages.length > 0 && showScrollButton;

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) {
      return;
    }

    textarea.style.height = "0px";
    const nextHeight = Math.min(Math.max(textarea.scrollHeight, 60), 220);
    textarea.style.height = `${nextHeight}px`;
    textarea.style.overflowY = textarea.scrollHeight > 220 ? "auto" : "hidden";
  }, [input]);

  useEffect(() => {
    if (!containerRef.current) {
      return;
    }

    function handleScroll() {
      const container = containerRef.current;
      if (!container) {
        return;
      }

      const remaining = container.scrollHeight - container.scrollTop - container.clientHeight;
      const pinnedToBottom = remaining <= 96;
      autoScrollRef.current = pinnedToBottom;
      setShowScrollButton(!pinnedToBottom);
    }

    handleScroll();
    const container = containerRef.current;
    container?.addEventListener("scroll", handleScroll, { passive: true });
    return () => container?.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    if (!lastMessage) {
      autoScrollRef.current = true;
      return;
    }

    if (!autoScrollRef.current && lastMessage.role !== "user") {
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      endRef.current?.scrollIntoView({
        behavior: lastMessage.role === "assistant" ? "auto" : "smooth",
        block: "end",
      });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [lastMessage, messages]);

  async function handleSend(override?: string) {
    const nextValue = (override ?? input).trim();
    if (!nextValue || store.isThinking || store.isSearching) {
      return;
    }

    setInput("");
    autoScrollRef.current = true;
    setShowScrollButton(false);
    await processUserMessage(nextValue);
  }

  async function handleRegenerate() {
    const lastUserMessage = [...messages].reverse().find((message) => message.role === "user");
    if (!lastUserMessage || store.isThinking || store.isSearching) {
      return;
    }

    await processUserMessage(lastUserMessage.content, { regenerate: true });
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void handleSend();
    }
  }

  return (
    <div className="flex h-dvh overflow-hidden bg-app-bg text-app-text">
      <Sidebar />

      <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <header className="shrink-0 border-b border-app-line bg-app-bg/88 px-3 py-3 backdrop-blur-xl sm:px-4 md:px-6 md:py-4">
          <div className="mx-auto max-w-5xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <button
                  type="button"
                  onClick={() => store.setSidebarOpen(!store.sidebarOpen)}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-app-line bg-app-surface text-app-text transition hover:bg-app-surface-strong md:hidden"
                >
                  {store.sidebarOpen ? <X size={18} /> : <Menu size={18} />}
                </button>

                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-semibold tracking-tight sm:text-lg">Mayra AI</span>
                    <span className="rounded-full bg-app-accent-soft px-2 py-0.5 text-[11px] font-medium text-app-accent">
                      Deep thinking
                    </span>
                  </div>
                  <p className="text-xs text-app-muted sm:text-sm">Gemma 4 preferred, created by Aryan Sir</p>
                </div>
              </div>

              <div className="hidden items-center gap-3 sm:flex">
                <ModelBadge />
                {messages.length ? (
                  <button
                    type="button"
                    onClick={() => store.clearHistory()}
                    className="rounded-full border border-app-line bg-app-surface px-3 py-2 text-xs font-medium text-app-muted transition hover:border-app-accent/35 hover:text-app-text"
                  >
                    Clear chat
                  </button>
                ) : null}
              </div>
            </div>

          <div className="mt-3 flex items-center justify-between gap-2 sm:hidden">
              <ModelBadge />
              {messages.length ? (
                <button
                  type="button"
                  onClick={() => store.clearHistory()}
                  className="rounded-full border border-app-line bg-app-surface px-3 py-2 text-[11px] font-medium text-app-muted transition hover:border-app-accent/35 hover:text-app-text"
                >
                  Clear
                </button>
              ) : null}
            </div>
          </div>
        </header>

        <div ref={containerRef} className="relative min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
          {messages.length === 0 ? (
            <EmptyState onSuggestion={(value) => void handleSend(value)} />
          ) : (
            <div className="mx-auto w-full max-w-[1600px] pb-6 pt-2 sm:pt-4 xl:px-6">
              {messages.map((message, index) => (
                <MessageBubble
                  key={message.id}
                  message={message}
                  isLastAssistant={index === messages.length - 1 && message.role === "assistant"}
                  onRegenerate={() => void handleRegenerate()}
                />
              ))}
              <AnimatePresence>
                <StatusStrip />
              </AnimatePresence>
              <div ref={endRef} />
            </div>
          )}
        </div>

        <AnimatePresence>
          {shouldShowScrollButton ? (
            <motion.button
              type="button"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              onClick={() => {
                autoScrollRef.current = true;
                endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
              }}
              className="absolute bottom-24 left-1/2 z-20 flex h-10 w-10 -translate-x-1/2 items-center justify-center rounded-full border border-app-line bg-app-surface text-app-text shadow-[0_18px_35px_rgba(0,0,0,0.25)] transition hover:border-app-accent/35 hover:bg-app-surface-strong sm:bottom-28 sm:h-11 sm:w-11"
            >
              <ArrowDown size={17} />
            </motion.button>
          ) : null}
        </AnimatePresence>

        <footer className="relative shrink-0 border-t border-app-line/60 bg-app-bg/92 px-3 pb-[calc(0.9rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur-xl sm:px-4 sm:pb-5 md:px-6">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-16 -translate-y-full bg-[linear-gradient(180deg,rgba(15,19,17,0)_0%,rgba(15,19,17,0.68)_72%,rgba(15,19,17,0.92)_100%)]" />
          <div className="mx-auto max-w-5xl">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void handleSend();
              }}
              className="rounded-[26px] border border-app-line bg-app-composer/95 p-2.5 shadow-[0_28px_80px_rgba(0,0,0,0.28)] backdrop-blur-2xl sm:rounded-[30px] sm:p-3"
            >
              <div className="flex items-end gap-3">
                <textarea
                  ref={textareaRef}
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={handleKeyDown}
                  rows={1}
                  placeholder="Message Mayra AI..."
                  disabled={store.isSearching || store.isThinking}
                  className="chat-textarea min-h-[60px] flex-1 resize-none bg-transparent px-2.5 py-2.5 text-[14px] leading-6 text-app-text outline-none placeholder:text-app-muted disabled:opacity-60 sm:min-h-[72px] sm:px-3 sm:py-3 sm:text-[15px] sm:leading-7"
                />

                <button
                  type="submit"
                  disabled={!input.trim() || store.isSearching || store.isThinking}
                  className="mb-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-app-accent text-[#032616] transition hover:brightness-110 disabled:cursor-not-allowed disabled:bg-app-surface-strong disabled:text-app-muted sm:h-12 sm:w-12"
                >
                  <SendHorizonal size={18} />
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 pb-1 pt-2 text-[11px] text-app-muted sm:px-3 sm:text-xs">
                <span>Gemma 4 E2B preferred with ultra-fast fallback and creator identity locked to Aryan Sir.</span>
                <span>Shift + Enter for new line</span>
              </div>
            </form>
          </div>
        </footer>
      </main>
    </div>
  );
}
