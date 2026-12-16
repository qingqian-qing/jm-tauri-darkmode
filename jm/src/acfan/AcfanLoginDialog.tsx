import { useState } from "react";
import { X } from "lucide-react";

import { acfanLogin, AcfanError } from "./client";

type AcfanLoginDialogProps = {
  open: boolean;
  onClose: () => void;
  onLoggedIn: (account: string) => void;
};

export default function AcfanLoginDialog(props: AcfanLoginDialogProps) {
  const [account, setAccount] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!props.open) return null;

  const submit = async () => {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      const name = await acfanLogin(account, password);
      setPassword("");
      props.onLoggedIn(name);
      props.onClose();
    } catch (e) {
      setError(e instanceof AcfanError ? e.message : e instanceof Error ? e.message : "登录失败");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-zinc-950/55 p-4 backdrop-blur-sm sm:items-center"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget && !busy) props.onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="登录 AcFan 账号"
        className="w-full max-w-sm rounded-xl border border-zinc-200 bg-surface p-5 text-zinc-900 shadow-2xl"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">登录 AcFan 账号</h2>
            <p className="mt-1 text-xs leading-5 text-zinc-500">
              登录后可发布动态、评论、点赞、关注和收藏。密码只用于本次登录，不会保存在本机。
            </p>
          </div>
          <button
            type="button"
            className="rounded-full p-1 text-zinc-500 hover:bg-zinc-50 hover:text-zinc-900"
            onClick={props.onClose}
            aria-label="关闭"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <label className="block">
            <span className="mb-1.5 block text-xs text-zinc-500">账号（6–12 位字母或数字）</span>
            <input
              value={account}
              onChange={(event) => setAccount(event.target.value)}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              className="h-11 w-full rounded-md border border-zinc-300 bg-surface px-3 text-sm outline-none focus:border-accent"
              placeholder="AcFan 账号"
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs text-zinc-500">密码（6–20 位）</span>
            <input
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              type="password"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              className="h-11 w-full rounded-md border border-zinc-300 bg-surface px-3 text-sm outline-none focus:border-accent"
              placeholder="登录密码"
              onKeyDown={(event) => {
                if (event.key === "Enter") void submit();
              }}
            />
          </label>
          {error ? (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs leading-5 text-red-700">
              {error}
            </div>
          ) : null}
          <button
            type="button"
            disabled={busy || !account.trim() || !password}
            onClick={() => void submit()}
            className="inline-flex h-11 w-full items-center justify-center rounded-pill bg-accent px-4 text-sm font-semibold text-accent-fg disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? "登录中…" : "登录"}
          </button>
        </div>
      </div>
    </div>
  );
}
