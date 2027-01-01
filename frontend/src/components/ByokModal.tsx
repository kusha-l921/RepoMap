"use client";

import React, { useEffect, useState } from "react";
import { Eye, EyeOff, KeyRound, Lock, Trash2, X } from "lucide-react";
import {
  DEFAULT_MODELS,
  PROVIDER_LABELS,
  type LlmProvider,
  type LocalLlmConfig,
} from "@/lib/llmConfig";

interface ByokModalProps {
  open: boolean;
  llmConfig: LocalLlmConfig;
  onClose: () => void;
  onSave: (next: LocalLlmConfig) => void;
  onClear: () => void;
}

export function ByokModal({
  open,
  llmConfig,
  onClose,
  onSave,
  onClear,
}: ByokModalProps) {
  const [provider, setProvider] = useState<LlmProvider>(llmConfig.provider);
  const [apiKey, setApiKey] = useState(llmConfig.apiKey);
  const [model, setModel] = useState(
    llmConfig.model || DEFAULT_MODELS[llmConfig.provider]
  );
  const [showKey, setShowKey] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setProvider(llmConfig.provider);
      setApiKey(llmConfig.apiKey);
      setModel(llmConfig.model || DEFAULT_MODELS[llmConfig.provider]);
      setFeedback(null);
    }
  }, [open, llmConfig]);

  if (!open) return null;

  const handleSelectProvider = (next: LlmProvider) => {
    setProvider(next);
    setModel(DEFAULT_MODELS[next]);
    setFeedback(null);
    if (next === "none") {
      setApiKey("");
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (provider !== "none" && !apiKey.trim()) {
      setFeedback("Enter an API key or choose Free Built-in.");
      return;
    }
    onSave({
      provider,
      apiKey,
      model: model || DEFAULT_MODELS[provider],
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="byok-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-[2px] border border-[#1E2330] bg-[#0D0F14] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#1E2330] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-[2px] border border-[#232938] bg-[#12151D] text-sky-400">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="byok-modal-title"
                className="text-sm font-semibold text-[#F4F4F6]"
              >
                AI Model &amp; Private Key
              </h2>
              <p className="text-xs text-zinc-400">
                Optional BYOK synthesis for Ask &ldquo;What Breaks?&rdquo;
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[2px] p-1.5 text-zinc-400 transition-colors hover:bg-[#12151D] hover:text-[#F4F4F6]"
            aria-label="Close AI key modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5 text-xs">
          <div className="flex flex-wrap gap-1.5">
            {(["none", "gemini", "groq", "openai"] as LlmProvider[]).map((prov) => (
              <button
                key={prov}
                type="button"
                onClick={() => handleSelectProvider(prov)}
                className={`rounded-[2px] border px-3 py-1.5 font-medium transition-colors ${
                  provider === prov
                    ? "border-sky-500/70 bg-sky-500/15 text-[#F4F4F6]"
                    : "border-[#232938] bg-[#12151D] text-zinc-400 hover:border-[#333D54] hover:text-[#F4F4F6]"
                }`}
              >
                {PROVIDER_LABELS[prov]}
              </button>
            ))}
          </div>

          {provider !== "none" && (
            <div className="space-y-3">
              <div>
                <label className="mb-1.5 block font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                  {PROVIDER_LABELS[provider]} API Key
                </label>
                <div className="relative">
                  <input
                    type={showKey ? "text" : "password"}
                    value={apiKey}
                    onChange={(e) => {
                      setApiKey(e.target.value);
                      setFeedback(null);
                    }}
                    placeholder={`Paste your ${PROVIDER_LABELS[provider]} key...`}
                    autoComplete="off"
                    className="w-full rounded-[2px] border border-[#232938] bg-[#12151D] py-2 pl-3 pr-9 font-mono text-xs text-[#F4F4F6] placeholder:text-zinc-500 focus:border-sky-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-[2px] p-1 text-zinc-400 hover:text-[#F4F4F6]"
                    aria-label={showKey ? "Hide API key" : "Show API key"}
                  >
                    {showKey ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                  Model Name
                </label>
                <input
                  type="text"
                  value={model}
                  onChange={(e) => {
                    setModel(e.target.value);
                    setFeedback(null);
                  }}
                  placeholder={DEFAULT_MODELS[provider]}
                  className="w-full rounded-[2px] border border-[#232938] bg-[#12151D] px-3 py-2 font-mono text-xs text-[#F4F4F6] placeholder:text-zinc-500 focus:border-sky-400 focus:outline-none"
                />
              </div>
            </div>
          )}

          {feedback && <p className="text-xs text-rose-400">{feedback}</p>}

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                onClear();
                setProvider("none");
                setApiKey("");
                setModel("");
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#232938] bg-[#12151D] px-3 py-2 font-medium text-zinc-400 transition-colors hover:border-[#333D54] hover:text-[#F4F4F6]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Key
            </button>
            <button
              type="submit"
              className="rounded-[2px] bg-sky-500 px-4 py-2 font-semibold text-[#06090F] transition-colors hover:bg-sky-400"
            >
              Save Locally
            </button>
          </div>

          <p className="flex items-start gap-2 text-[11px] leading-relaxed text-zinc-400">
            <Lock className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
            <span>
              Saved strictly in your browser&apos;s localStorage. Sent only per impact
              query and never stored on the server.
            </span>
          </p>
        </form>
      </div>
    </div>
  );
}
