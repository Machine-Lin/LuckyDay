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
    <main className="mx-auto w-full max-w-5xl px-5 py-12 sm:px-6 sm:py-20">
      <header className="border-b border-rule pb-12 text-center">
        <p className="text-left text-xs font-bold uppercase tracking-[0.25em] text-ink-muted">
          AI Settings · AI 设置
        </p>
        <h1 className="mt-4 font-display text-4xl font-black leading-[0.95] tracking-tight text-ink sm:text-[65px]">
          AI 设置
        </h1>
        <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-ink-muted">
          配置 AI 解读使用的模型服务；密钥仅存服务端，不写死在代码与配置文件中
        </p>
        <p className="mx-auto mt-4 max-w-xl border-l-2 border-rule pl-4 text-left text-xs leading-relaxed text-ink-muted">
          说明：本应用已内部配置 DeepSeek API 密钥，开箱即可使用（暂无模型服务）；若你在此自行填写密钥，将优先使用你的密钥，内部密钥自动停止调用。
        </p>
      </header>

      {loading ? (
        <p className="mt-12 text-sm text-ink-muted">正在读取配置…</p>
      ) : (
        <section className="mt-12">
          <div className="space-y-8">
            <label className="block">
              <span className="text-xs font-bold uppercase tracking-[0.16em] text-ink">
                模型服务
              </span>
              <select
                value={provider}
                onChange={(e) => handleProviderChange(e.target.value)}
                className="field mt-2"
              >
                {PROVIDERS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-bold uppercase tracking-[0.16em] text-ink">API 密钥</span>
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={configured ? `已配置（${configured}），留空保持不变` : "请输入 API 密钥"}
                autoComplete="off"
                className="field mt-2"
              />
              {configured && (
                <span className="mt-2 block text-xs text-ink-muted">已配置密钥：{configured}</span>
              )}
            </label>

            <label className="block">
              <span className="text-xs font-bold uppercase tracking-[0.16em] text-ink">接口地址（Base URL）</span>
              <input
                type="text"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="https://api.deepseek.com"
                className="field mt-2"
              />
            </label>

            <label className="block">
              <span className="text-xs font-bold uppercase tracking-[0.16em] text-ink">模型名称</span>
              <input
                type="text"
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
                placeholder="deepseek-chat"
                className="field mt-2"
              />
            </label>

            <label className="block">
              <span className="text-xs font-bold uppercase tracking-[0.16em] text-ink">超时（毫秒）</span>
              <input
                type="number"
                min={1000}
                max={120000}
                value={timeoutMs}
                onChange={(e) => setTimeoutMs(e.target.value)}
                className="field mt-2"
              />
            </label>

            <div className="flex flex-wrap items-center gap-4 border-t border-rule pt-8">
              <button onClick={save} disabled={saving} className="btn btn-primary">
                {saving ? "保存中…" : "保存"}
              </button>
              {message && <span className="text-sm text-ink">{message}</span>}
              {error && <span className="text-sm text-accent">{error}</span>}
            </div>
          </div>
        </section>
      )}
    </main>
  );
}