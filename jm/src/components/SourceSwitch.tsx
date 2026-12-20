import { BookOpen, Film } from "lucide-react";
import { useSourceMode } from "../source";

const options = [
  { id: "jm", label: "JM", hint: "JM 漫画", Icon: BookOpen },
  { id: "acfan", label: "A站", hint: "A站视频", Icon: Film },
] as const;

export default function SourceSwitch() {
  const [source, setSource] = useSourceMode();
  return (
    <div role="group" aria-label="首页来源" className="flex flex-none rounded-full bg-zinc-900/[0.07] p-1 ring-1 ring-inset ring-zinc-900/[0.06]">
      {options.map(({ id, label, hint, Icon }) => (
        <button
          key={id}
          type="button"
          title={hint}
          aria-pressed={source === id}
          onClick={() => setSource(id)}
          className={`flex h-9 min-w-14 items-center justify-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition-colors ${
            source === id ? "bg-surface text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900"
          }`}
        >
          <Icon className="hidden size-4 min-[340px]:block" aria-hidden="true" />{label}
        </button>
      ))}
    </div>
  );
}

export const homeSearchClass = "flex h-11 min-w-0 flex-1 items-center gap-2 rounded-2xl bg-surface pl-3.5 text-sm text-zinc-600 focus-within:ring-2 focus-within:ring-accent/40";
export const homeTabClass = "relative h-10 flex-none px-1 text-[15px] font-medium text-zinc-600 transition-colors hover:text-zinc-900 aria-pressed:font-bold aria-pressed:text-zinc-900 aria-pressed:after:absolute aria-pressed:after:inset-x-2 aria-pressed:after:bottom-0 aria-pressed:after:h-[3px] aria-pressed:after:rounded-full aria-pressed:after:bg-accent";
