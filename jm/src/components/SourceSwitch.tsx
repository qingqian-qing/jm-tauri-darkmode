import { BookOpen, Film } from "lucide-react";

import { useSourceMode, type SourceMode } from "../source";

const OPTIONS: Array<{ id: SourceMode; label: string; hint: string; Icon: typeof BookOpen }> = [
  { id: "jm", label: "JM", hint: "漫画", Icon: BookOpen },
  { id: "acfan", label: "A站", hint: "影视 · 社区", Icon: Film },
];

export default function SourceSwitch() {
  const [source, setSource] = useSourceMode();
  return (
    <div
      role="tablist"
      aria-label="首页来源"
      className="grid grid-cols-2 gap-1 rounded-2xl border border-zinc-200 bg-white p-1 shadow-sm"
    >
      {OPTIONS.map(({ id, label, hint, Icon }) => {
        const active = source === id;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => setSource(id)}
            className={[
              "flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-left transition-all",
              active
                ? "bg-zinc-900 text-white shadow-sm"
                : "text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900",
            ].join(" ")}
          >
            <Icon className="h-4 w-4 flex-none" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold leading-4">{label}</span>
              <span
                className={`block text-[10px] leading-3 ${active ? "text-white/60" : "text-zinc-400"}`}
              >
                {hint}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
