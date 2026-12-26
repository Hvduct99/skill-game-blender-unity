"use client";

import { ArrowRight, CheckCircle2, ExternalLink, KeyRound, Loader2, PlugZap, Trash2, X, XCircle } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  chainFor,
  PROVIDER_IDS,
  PROVIDERS,
  ROLE_IDS,
  ROLES,
  type KeyProfile,
  type KeyRole,
  type KeyTest,
  type ProviderId,
} from "@/lib/providers";
import type { Keys } from "@/lib/useKeys";

const STAGES = [
  { role: "script_planner", title: "1. Viết kịch bản" },
  { role: "detail_executor", title: "2. Làm chi tiết" },
] as const;

const errorText = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi xảy ra.");

/** Cho thấy key nào được hỏi trước, key nào thay khi key trước hỏng. */
function Chains({ keys }: { keys: KeyProfile[] }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {STAGES.map(({ role, title }) => (
        <section key={role} className="rounded-xl bg-white/80 p-3">
          <h3 className="text-xs font-bold text-stone-900">{title}</h3>
          <ol className="mt-1.5 flex flex-wrap items-center gap-1 text-xs">
            {chainFor(keys, role).map((key, i) => (
              <li key={key.id} className="flex items-center gap-1">
                {i > 0 && <ArrowRight className="h-3 w-3 text-stone-500" aria-label="hỏng thì chuyển sang" />}
                <span
                  className={`rounded-full px-2 py-0.5 font-semibold ${
                    i === 0 ? "bg-red-600 text-white" : "bg-orange-100 text-orange-900"
                  }`}
                >
                  {PROVIDERS[key.provider].label}
                </span>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

function KeyRow({ profile, api, testNow }: { profile: KeyProfile; api: Keys; testNow: boolean }) {
  const { label, models } = PROVIDERS[profile.provider];
  const [model, setModel] = useState(profile.model);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [test, setTest] = useState<KeyTest | null>(null);
  const [error, setError] = useState<string | null>(null);

  const attempt = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const runTest = () => attempt(async () => setTest(await api.test(profile.id)));
  const saveModel = () => {
    const next = model.trim();
    if (!next || next === profile.model) return setModel(profile.model);
    void attempt(async () => {
      await api.update(profile.id, { model: next });
      setTest(await api.test(profile.id));
    });
  };

  // Vừa thêm key xong thì kiểm tra luôn, khỏi phải bấm.
  const started = useRef(false);
  useEffect(() => {
    if (!testNow || started.current) return;
    started.current = true;
    void runTest();
  });

  const suggestions = test?.models.length ? test.models : models;
  return (
    <li className="rounded-xl bg-white/80 p-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-sm font-bold text-stone-900">{label}</span>
        <code className="font-mono text-xs text-stone-600">{profile.masked}</code>
        <span className="flex-1" />
        <button type="button" className="btn-soft py-1 text-xs" disabled={busy} onClick={runTest}>
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlugZap className="h-3.5 w-3.5" />}
          Kiểm tra kết nối
        </button>
        {confirming ? (
          <button
            type="button"
            className="btn-primary py-1 text-xs"
            onBlur={() => setConfirming(false)}
            onClick={() => void attempt(() => api.remove(profile.id))}
            autoFocus
          >
            Xoá thật
          </button>
        ) : (
          <button
            type="button"
            className="icon-btn"
            aria-label={`Xoá key ${label}`}
            disabled={busy}
            onClick={() => setConfirming(true)}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="mt-2 grid gap-2 sm:grid-cols-[11rem_1fr]">
        <select
          className="field py-1.5"
          aria-label={`Vai trò của key ${label}`}
          value={profile.role}
          disabled={busy}
          onChange={(e) => {
            const role = e.target.value as KeyRole;
            void attempt(() => api.update(profile.id, { role }));
          }}
        >
          {ROLE_IDS.map((role) => (
            <option key={role} value={role}>{ROLES[role]}</option>
          ))}
        </select>
        <div>
          <input
            className="field py-1.5 font-mono text-xs"
            aria-label={`Model của key ${label}`}
            list={`models-${profile.id}`}
            value={model}
            disabled={busy}
            onChange={(e) => setModel(e.target.value)}
            onBlur={saveModel}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          />
          <datalist id={`models-${profile.id}`}>
            {suggestions.map((m) => <option key={m} value={m} />)}
          </datalist>
        </div>
      </div>

      <div aria-live="polite">
        {error && <p className="mt-2 text-xs font-medium text-red-700">{error}</p>}
        {test && !busy && !error && (
          <p className={`mt-2 flex items-start gap-1.5 text-xs font-medium ${test.ok ? "text-green-800" : "text-red-700"}`}>
            {test.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <XCircle className="h-4 w-4 shrink-0" />}
            {test.message}
          </p>
        )}
      </div>
    </li>
  );
}

function AddKey({ api, onAdded }: { api: Keys; onAdded: (id: string) => void }) {
  const [provider, setProvider] = useState<ProviderId>("gemini");
  const [role, setRole] = useState<KeyRole>(PROVIDERS.gemini.defaultRole);
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const info = PROVIDERS[provider];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const added = await api.add({ provider, role, model: info.defaultModel, apiKey });
      setApiKey("");
      onAdded(added.id);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} aria-label="Thêm API key" className="rounded-xl bg-orange-50 p-3">
      <div role="group" aria-label="Nhà cung cấp" className="flex flex-wrap gap-1.5">
        {PROVIDER_IDS.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={provider === id}
            onClick={() => {
              setProvider(id);
              setRole(PROVIDERS[id].defaultRole);
              setError(null);
            }}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
              provider === id ? "bg-red-600 text-white" : "bg-white text-stone-700 hover:bg-orange-100"
            }`}
          >
            {PROVIDERS[id].label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs leading-relaxed text-stone-700">
        {info.note}{" "}
        <a
          href={info.keyUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-red-700 underline decoration-red-300 underline-offset-2 hover:decoration-red-700"
        >
          Lấy key <ExternalLink className="h-3 w-3" />
        </a>
      </p>
      <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_9.5rem_auto]">
        <input
          type="password"
          className="field"
          aria-label="API key"
          placeholder={`Dán key ${info.label} vào đây`}
          value={apiKey}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => setApiKey(e.target.value)}
        />
        <select
          className="field"
          aria-label="Vai trò"
          value={role}
          onChange={(e) => setRole(e.target.value as KeyRole)}
        >
          {ROLE_IDS.map((id) => <option key={id} value={id}>{ROLES[id]}</option>)}
        </select>
        <button type="submit" className="btn-primary" disabled={busy || !apiKey.trim()}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Lưu key
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-xs font-medium text-red-700">{error}</p>}
    </form>
  );
}

/** Kho API key: thêm key, giao vai trò, chọn model, kiểm tra kết nối. */
export function ApiKeyFactory({ api, onClose }: { api: Keys; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-label="Kho API key"
      onClose={onClose}
      className="m-auto max-h-[min(46rem,calc(100dvh-1rem))] w-[min(44rem,calc(100vw-1rem))] max-w-none overflow-hidden rounded-2xl bg-[#FFF3E4] p-0 backdrop:bg-stone-900/50"
    >
      <div className="flex max-h-[inherit] flex-col">
        <header className="flex items-center gap-2 border-b border-orange-900/10 bg-white/80 py-2 pl-4 pr-2">
          <KeyRound className="h-4 w-4 text-red-600" />
          <h2 className="min-w-0 flex-1 text-sm font-bold text-stone-900">Kho API key</h2>
          <button type="button" className="icon-btn" aria-label="Đóng" onClick={() => dialog.current?.close()}>
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          <AddKey api={api} onAdded={setJustAdded} />
          {api.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">{api.error}</p>}
          {api.keys && api.keys.length > 0 && (
            <>
              <Chains keys={api.keys} />
              <ul className="space-y-2">
                {api.keys.map((key) => (
                  <KeyRow key={key.id} profile={key} api={api} testNow={key.id === justAdded} />
                ))}
              </ul>
            </>
          )}
          <p className="text-xs leading-relaxed text-stone-600">
            Key được Windows mã hoá và cất ngoài thư mục dự án, nên không lên GitHub. Key đầu dãy hỏng hoặc hết
            lượt thì tự chuyển sang key kế tiếp.
          </p>
        </div>
      </div>
    </dialog>
  );
}
