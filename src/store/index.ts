import { create } from "zustand";
import { CLOUD_PROVIDER_LABEL, PREFERRED_CLOUD_MODEL } from "../lib/model-config";

export type AppModel = "MAYRA_CLOUD" | "MAYRA_LOCAL";

export interface SourceCard {
  id: string;
  sourceType: "DUCKDUCKGO" | "WIKIPEDIA" | "LOCAL";
  title: string;
  url: string;
  snippet: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  sources?: SourceCard[];
  timestamp: number;
}

export interface Conversation {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: number;
}

interface AppState {
  conversations: Conversation[];
  activeConversationId: string | null;
  createConversation: () => string;
  setActiveConversation: (id: string) => void;
  deleteConversation: (id: string) => void;

  getMessages: () => ChatMessage[];
  addMessage: (message: Omit<ChatMessage, "id" | "timestamp">) => string;
  updateMessage: (id: string, updates: Partial<ChatMessage>) => void;
  appendMessageContent: (id: string, chunk: string, sources?: SourceCard[]) => void;
  clearHistory: () => void;

  isThinking: boolean;
  setIsThinking: (thinking: boolean) => void;
  isSearching: boolean;
  setIsSearching: (searching: boolean) => void;
  statusLabel: string | null;
  setStatusLabel: (label: string | null) => void;

  activeModel: AppModel;
  setActiveModel: (model: AppModel) => void;
  activeModelLabel: string;
  setActiveModelLabel: (label: string) => void;
  requestedModelLabel: string | null;
  setRequestedModelLabel: (label: string | null) => void;
  activeProviderLabel: string;
  setActiveProviderLabel: (label: string) => void;
  latencyMS: number | null;
  setLatencyMS: (ms: number | null) => void;
  firstTokenMS: number | null;
  setFirstTokenMS: (ms: number | null) => void;

  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
}

const NEW_CHAT_TITLE = "New chat";

function generateId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function getConversationTitle(message: string) {
  const normalized = message.trim().replace(/\s+/g, " ");
  if (!normalized) return NEW_CHAT_TITLE;
  return normalized.length > 42 ? `${normalized.slice(0, 42)}...` : normalized;
}

export const useAppStore = create<AppState>((set, get) => ({
  conversations: [],
  activeConversationId: null,

  createConversation: () => {
    const id = generateId();
    const conversation: Conversation = {
      id,
      title: NEW_CHAT_TITLE,
      messages: [],
      createdAt: Date.now(),
    };

    set((state) => ({
      conversations: [conversation, ...state.conversations],
      activeConversationId: id,
    }));

    return id;
  },

  setActiveConversation: (id) => set({ activeConversationId: id }),

  deleteConversation: (id) =>
    set((state) => {
      const conversations = state.conversations.filter((conversation) => conversation.id !== id);

      return {
        conversations,
        activeConversationId:
          state.activeConversationId === id ? (conversations[0]?.id ?? null) : state.activeConversationId,
      };
    }),

  getMessages: () => {
    const state = get();
    return state.conversations.find((conversation) => conversation.id === state.activeConversationId)?.messages ?? [];
  },

  addMessage: (message) => {
    const id = generateId();

    set((state) => {
      if (!state.activeConversationId) {
        return state;
      }

      return {
        conversations: state.conversations.map((conversation) => {
          if (conversation.id !== state.activeConversationId) {
            return conversation;
          }

          const nextMessage: ChatMessage = {
            ...message,
            id,
            timestamp: Date.now(),
          };

          const shouldRenameConversation = conversation.title === NEW_CHAT_TITLE && message.role === "user";

          return {
            ...conversation,
            title: shouldRenameConversation ? getConversationTitle(message.content) : conversation.title,
            messages: [...conversation.messages, nextMessage],
          };
        }),
      };
    });

    return id;
  },

  updateMessage: (id, updates) =>
    set((state) => ({
      conversations: state.conversations.map((conversation) => ({
        ...conversation,
        messages: conversation.messages.map((message) =>
          message.id === id ? { ...message, ...updates } : message,
        ),
      })),
    })),

  appendMessageContent: (id, chunk, sources) =>
    set((state) => ({
      conversations: state.conversations.map((conversation) => ({
        ...conversation,
        messages: conversation.messages.map((message) =>
          message.id === id
            ? {
                ...message,
                content: `${message.content}${chunk}`,
                ...(sources ? { sources } : {}),
              }
            : message,
        ),
      })),
    })),

  clearHistory: () =>
    set((state) => ({
      conversations: state.conversations.map((conversation) =>
        conversation.id === state.activeConversationId
          ? { ...conversation, messages: [], title: NEW_CHAT_TITLE }
          : conversation,
      ),
    })),

  isThinking: false,
  setIsThinking: (thinking) => set({ isThinking: thinking }),
  isSearching: false,
  setIsSearching: (searching) => set({ isSearching: searching }),
  statusLabel: null,
  setStatusLabel: (label) => set({ statusLabel: label }),

  activeModel: "MAYRA_CLOUD",
  setActiveModel: (model) => set({ activeModel: model }),
  activeModelLabel: PREFERRED_CLOUD_MODEL,
  setActiveModelLabel: (label) => set({ activeModelLabel: label }),
  requestedModelLabel: PREFERRED_CLOUD_MODEL,
  setRequestedModelLabel: (label) => set({ requestedModelLabel: label }),
  activeProviderLabel: CLOUD_PROVIDER_LABEL,
  setActiveProviderLabel: (label) => set({ activeProviderLabel: label }),
  latencyMS: null,
  setLatencyMS: (ms) => set({ latencyMS: ms }),
  firstTokenMS: null,
  setFirstTokenMS: (ms) => set({ firstTokenMS: ms }),

  sidebarOpen: false,
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
}));
