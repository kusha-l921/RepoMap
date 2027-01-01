export type LlmProvider = "none" | "gemini" | "groq" | "openai";

export interface LocalLlmConfig {
  provider: LlmProvider;
  apiKey: string;
  model: string;
}

export const BYOK_STORAGE_KEY = "repomap_byok_config_v1";

export const DEFAULT_MODELS: Record<LlmProvider, string> = {
  none: "",
  gemini: "gemini-2.5-flash",
  groq: "llama-3.3-70b-versatile",
  openai: "gpt-4o-mini",
};

export const PROVIDER_LABELS: Record<LlmProvider, string> = {
  none: "Free Built-in",
  gemini: "Gemini",
  groq: "Groq",
  openai: "OpenAI",
};

export const EMPTY_LLM_CONFIG: LocalLlmConfig = {
  provider: "none",
  apiKey: "",
  model: "",
};

export function loadLocalLlmConfig(): LocalLlmConfig {
  if (typeof window === "undefined") return EMPTY_LLM_CONFIG;
  try {
    const raw = window.localStorage.getItem(BYOK_STORAGE_KEY);
    if (!raw) return EMPTY_LLM_CONFIG;
    const parsed = JSON.parse(raw) as Partial<LocalLlmConfig>;
    const provider: LlmProvider =
      parsed.provider === "gemini" ||
      parsed.provider === "groq" ||
      parsed.provider === "openai"
        ? parsed.provider
        : "none";
    return {
      provider,
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
      model:
        typeof parsed.model === "string" && parsed.model.trim()
          ? parsed.model
          : DEFAULT_MODELS[provider],
    };
  } catch {
    return EMPTY_LLM_CONFIG;
  }
}

export function saveLocalLlmConfig(config: LocalLlmConfig): LocalLlmConfig {
  const normalized: LocalLlmConfig = {
    provider: config.provider,
    apiKey: config.provider === "none" ? "" : config.apiKey.trim(),
    model:
      config.provider === "none"
        ? ""
        : config.model.trim() || DEFAULT_MODELS[config.provider],
  };
  if (typeof window !== "undefined") {
    if (normalized.provider === "none" || !normalized.apiKey) {
      window.localStorage.removeItem(BYOK_STORAGE_KEY);
    } else {
      window.localStorage.setItem(BYOK_STORAGE_KEY, JSON.stringify(normalized));
    }
  }
  return normalized;
}

export function clearLocalLlmConfig(): LocalLlmConfig {
  if (typeof window !== "undefined") {
    window.localStorage.removeItem(BYOK_STORAGE_KEY);
  }
  return EMPTY_LLM_CONFIG;
}
