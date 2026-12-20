import { useState } from "react";
import { BookOpen, ChevronRight, Globe2, HardDrive, Info, LogOut, Palette, Search, UserRound, X } from "lucide-react";
import type { Session } from "../auth/session";

export const categories = {
  appearance: { title: "外观与主题", Icon: Palette, keywords: "深色 浅色 主题色 夜间 系统" },
  reader: { title: "漫画阅读", Icon: BookOpen, keywords: "音量键 翻页 连续阅读 图片大小 滚轮 并发 性能 沉浸式" },
  network: { title: "网络与代理", Icon: Globe2, keywords: "域名 测速 API A站 测试 线路 SOCKS5 HTTP" },
  storage: { title: "缓存与备份", Icon: HardDrive, keywords: "阅读进度 导出 导入 清除 删除 空间" },
  about: { title: "关于与更新", Icon: Info, keywords: "版本 发布" },
};
export type SettingsCategory = keyof typeof categories;

const iconTones: Record<SettingsCategory, string> = {
  appearance: "bg-violet-500/10 text-violet-600 dark:text-violet-300",
  reader: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
  network: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
  storage: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  about: "bg-zinc-100 text-zinc-700",
};

const groups: { title: string; items: SettingsCategory[] }[] = [
  { title: "个性化", items: ["appearance", "reader"] },
  { title: "应用", items: ["network", "storage", "about"] },
];

export default function SettingsIndex(props: {
  user: Session["user"];
  summaries: Record<SettingsCategory, string>;
  onSelect: (category: SettingsCategory) => void;
  onLogout: () => void;
}) {
  const { user } = props;
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const visible = groups.map(({ title, items }) => ({
    title,
    items: items.filter((key) =>
      [title, categories[key].title, categories[key].keywords, props.summaries[key]]
        .some((text) => text.toLowerCase().includes(term)),
    ),
  })).filter(({ items }) => items.length);
  return (
    <>
      <div className="flex items-center gap-2 rounded-full bg-zinc-50 px-4 focus-within:ring-2 focus-within:ring-accent/50">
        <Search className="h-4 w-4 shrink-0 text-zinc-500" aria-hidden />
        <input className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none" aria-label="搜索设置"
          value={query} placeholder="搜索设置" onChange={(event) => setQuery(event.target.value)} />
        {query && <button type="button" aria-label="清空搜索" className="grid h-11 w-9 place-items-center" onClick={() => setQuery("")}><X className="h-4 w-4" /></button>}
      </div>
      {(!term || `账号 用户名 登录 退出 uid 金币 ${user.username}`.toLowerCase().includes(term)) ? (
      <div className="flex items-center gap-3 rounded-[18px] bg-surface p-4">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-accent/10 text-accent">
          <UserRound className="h-6 w-6" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-base font-semibold">{user.username}</div>
          <div className="truncate text-xs text-zinc-600">JM · UID {String(user.uid)}</div>
          <div className="mt-1 flex flex-wrap gap-x-2 text-xs text-accent">
            {user.level != null && <span>LV{user.level}{user.level_name ? ` · ${user.level_name}` : ""}</span>}
            <span>{user.coin} 金币</span>
          </div>
        </div>
        <button type="button" onClick={props.onLogout} aria-label="退出 JM 登录"
          className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-full bg-zinc-50 px-3 text-xs text-zinc-600 hover:bg-zinc-100">
          <LogOut className="h-4 w-4" />退出
        </button>
      </div>
      ) : !visible.length ? <p role="status" className="p-4 text-center text-sm text-zinc-600">没有找到对应设置</p> : null}
      {visible.map(({ title, items }) => (
        <section key={title}>
          <h2 className="mb-3 mt-2 text-lg font-semibold tracking-tight text-zinc-900">{title}</h2>
          <div className="overflow-hidden rounded-[18px] bg-surface">
            {items.map((key, index) => {
              const { title, Icon } = categories[key];
              return (
                <button type="button" key={key} onClick={() => props.onSelect(key)}
                  className="flex w-full items-center gap-3 pl-4 text-left transition-colors hover:bg-accent/5 active:bg-accent/10">
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${iconTones[key]}`}>
                    <Icon className="h-5 w-5" aria-hidden />
                  </span>
                  <span className={`flex min-w-0 flex-1 items-center gap-2 py-3.5 pr-4 ${index ? "border-t border-zinc-200/60" : ""}`}>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-medium">{title}</span>
                      <span className="mt-0.5 block truncate text-xs text-zinc-600">{props.summaries[key]}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-zinc-500" aria-hidden />
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}
