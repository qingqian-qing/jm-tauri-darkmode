import { useState } from "react";
import { X } from "lucide-react";

import { acfanLogin, acfanRegister, AcfanError } from "./client";

type AcfanLoginDialogProps = {
  open: boolean;
  onClose: () => void;
  onLoggedIn: (account: string) => void;
};

export default function AcfanLoginDialog(props: AcfanLoginDialogProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [account, setAccount] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!props.open) return null;

  const submit = async () => {
    if (busy) return;
    setError("");
    if (mode === "register" && password !== confirm) {
      setError("两次输入的密码不一致");
      return;
    }
    setBusy(true);
    try {
      const name =
        mode === "register"
          ? await acfanRegister(account, password)
          : await acfanLogin(account, password);
      setPassword("");
      setConfirm("");
      props.onLoggedIn(name);
      props.onClose();
    } catch (e) {
      setError(e instanceof AcfanError ? e.message : e instanceof Error ? e.message : "操作失败");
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
        aria-label={mode === "register" ? "注册 AcFan 账号" : "登录 AcFan 账号"}
        className="w-full max-w-sm rounded-xl border border-zinc-200 bg-surface p-5 text-zinc-900 shadow-2xl"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">
              {mode === "register" ? "注册 AcFan 账号" : "登录 AcFan 账号"}
            </h2>
            <p className="mt-1 text-xs leading-5 text-zinc-500">
              {mode === "register"
                ? "账号为 6–12 位英文字母或数字，密码 6–20 位。注册即创建 AcFan 平台账号。"
                : "登录后可发布动态、评论、点赞、关注和收藏。密码只用于本次登录，不会保存在本机。"}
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

        <div className="mt-4 flex rounded-pill bg-zinc-50 p-1">
          {(["login", "register"] as const).map((item) => (
            <button
              key={item}
              type="button"
              disabled={busy}
              onClick={() => {
                setMode(item);
                setError("");
              }}
              className={[
                "flex-1 rounded-pill px-3 py-1.5 text-xs font-medium transition-colors",
                mode === item ? "bg-accent text-accent-fg" : "text-zinc-600 hover:text-zinc-900",
              ].join(" ")}
            >
              {item === "login" ? "登录" : "注册"}
            </button>
          ))}
        </div>

        <div className="mt-4 space-y-3">
          <label className="block">
            <span className="mb-1.5 block text-xs text-zinc-500">
              账号（6–12 位字母或数字）
            </span>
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
                if (event.key === "Enter" && mode === "login") void submit();
              }}
            />
          </label>
          {mode === "register" ? (
            <label className="block">
              <span className="mb-1.5 block text-xs text-zinc-500">确认密码</span>
              <input
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                type="password"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                className="h-11 w-full rounded-md border border-zinc-300 bg-surface px-3 text-sm outline-none focus:border-accent"
                placeholder="再输入一次密码"
                onKeyDown={(event) => {
                  if (event.key === "Enter") void submit();
                }}
              />
            </label>
          ) : null}
          {error ? (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs leading-5 text-red-700">
              {error}
            </div>
          ) : null}
          <button
            type="button"
            disabled={busy || !account.trim() || !password || (mode === "register" && !confirm)}
            onClick={() => void submit()}
            className="inline-flex h-11 w-full items-center justify-center rounded-pill bg-accent px-4 text-sm font-semibold text-accent-fg disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? "处理中…" : mode === "register" ? "注册并登录" : "登录"}
          </button>
        </div>
      </div>
    </div>
  );
}
