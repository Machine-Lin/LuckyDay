"use client";

import { useEffect, useState } from "react";

/** 提供商预设（与 lib/ai-config.ts AI_PROVIDER_PRESETS 保持一致） */
const PROVIDERS = [
  { value: "deepseek", label: "DeepSeek 官方", baseUrl: "https://api.deepseek.com", modelName: "deepseek-chat" },
  { value: "gitee", label: "Gitee AI（自注册）", baseUrl: "https://ai.gitee.com/v1", modelName: "Qwen2.5-72B-Instruct" },
  { value: "custom", label: "自定义（OpenAI 兼容）", baseUrl: "", modelName: "" },
] as const;

interface ConfigView {
  provider: string;
  baseUrl: string;
  modelName: string;
  timeoutMs: number;
  apiKeyConfigured: boolean;
  apiKeyMasked: string;
}

/**
 * AI 设置页（运行时 key 配置，NFR-07）
 * 密钥不写死在代码与配置文件中：在此填写（或选择 Gitee AI 自注册令牌）后仅存服务端，
 * 客户端只回显掩码，不回显明文。
 */
export default function AiSettingsPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [provider, setProvider] = useState<string>("deepseek");
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [modelName, setModelName] = useState("");
  const [timeoutMs, setTimeoutMs] = useState("30000");
  const [configured, setConfigured] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/ai/config");
        const json = (await res.json()) as { code: number; data: ConfigView };
        if (active && json.code === 0 && json.data) {
          const d = json.data;
          setProvider(d.provider ?? "deepseek");
          setBaseUrl(d.baseUrl ?? "");
          setModelName(d.modelName ?? "");
          setTimeoutMs(String(d.timeoutMs ?? 30000));
          setConfigured(d.apiKeyConfigured ? d.apiKeyMasked : null);
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : "读取配置失败");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleProviderChange = (value: string) => {
    setProvider(value);
    const preset = PROVIDERS.find((p) => p.value === value);
    if (preset && preset.value !== "custom") {
      setBaseUrl(preset.baseUrl);
      setModelName(preset.modelName);
    }
  };

  const save = async () => {
    setMessage(null);
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/ai/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          apiKey: apiKey.trim() || undefined,
          baseUrl: baseUrl.trim() || undefined,
          modelName: modelName.trim() || undefined,
          timeoutMs: Number(timeoutMs) || undefined,
        }),
      });
      const json = (await res.json()) as { code: number; message: string; data: ConfigView };
      if (json.code !== 0) {
        setError(json.message || "保存失败");
        return;
      }
      const d = json.data;
      setConfigured(d.apiKeyConfigured ? d.apiKeyMasked : null);
      setApiKey("");
      setMessage("已保存");
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <header className="mb-8">
        <h1 className="text-2xl font-semibold tracking-wide text-ink">AI 设置</h1>
        <p className="muted mt-1 text-sm">
          配置 AI 解读使用的模型服务；密钥仅存服务端，不写死在代码与配置文件中
        </p>
      </header>

      <section className="card p-6">
        {loading ? (
          <p className="muted text-sm">正在读取配置…</p>
        ) : (
          <div className="space-y-4">
            <label className="block">
              <span className="text-sm font-medium text-ink">模型服务</span>
              <select
                value={provider}
                onChange={(e) => handleProviderChange(e.target.value)}
                className="mt-1 w-full rounded-md border border-ink/20 bg-white px-3 py-2 text-sm"
              >
                {PROVIDERS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-medium text-ink">API 密钥</span>
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={configured ? `已配置（${configured}），留空保持不变` : "请输入 API 密钥"}
                autoComplete="off"
                className="mt-1 w-full rounded-md border border-ink/20 px-3 py-2 text-sm"
              />
              {configured && <span className="muted mt-1 block text-xs">已配置密钥：{configured}</span>}
            </label>

            <label className="block">
              <span className="text-sm font-medium text-ink">接口地址（Base URL）</span>
              <input
                type="text"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="https://api.deepseek.com"
                className="mt-1 w-full rounded-md border border-ink/20 px-3 py-2 text-sm"
              />
            </label>

            <label className="block">
              <span className="text-sm font-medium text-ink">模型名称</span>
              <input
                type="text"
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
                placeholder="deepseek-chat"
                className="mt-1 w-full rounded-md border border-ink/20 px-3 py-2 text-sm"
              />
            </label>

            <label className="block">
              <span className="text-sm font-medium text-ink">超时（毫秒）</span>
              <input
                type="number"
                min={1000}
                max={120000}
                value={timeoutMs}
                onChange={(e) => setTimeoutMs(e.target.value)}
                className="mt-1 w-full rounded-md border border-ink/20 px-3 py-2 text-sm"
              />
            </label>

            <div className="flex items-center gap-3 pt-2">
              <button
                onClick={save}
                disabled={saving}
                className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {saving ? "保存中…" : "保存"}
              </button>
              {message && <span className="text-sm text-green-700">{message}</span>}
              {error && <span className="text-sm text-cinnabar">{error}</span>}
            </div>
          </div>
        )}
      </section>
    </main>
  );
}