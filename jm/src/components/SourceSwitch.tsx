import type { ReactNode } from "react";
import { BookOpen, Film } from "lucide-react";
import { useSourceMode } from "../source";

const options = [
  { id: "jm", label: "JM", hint: "JM 漫画", Icon: BookOpen },
  { id: "acfan", label: "A站", hint: "A站视频", Icon: Film },
] as const;

export default function SourceSwitch() {
  const [source, setSource] = useSourceMode();
  return (
    <div role="group" aria-label="首页来源" className="flex flex-none rounded-pill border border-hairline bg-surface/80 p-0.5">
      {options.map(({ id, label, hint, Icon }) => (
        <button
          key={id}
          type="button"
          title={hint}
          aria-pressed={source === id}
          onClick={() => setSource(id)}
          className={`flex h-10 min-w-11 items-center justify-center gap-1.5 rounded-pill px-2 text-[13px] font-semibold transition-colors sm:px-3 ${
            source === id ? "bg-accent text-accent-fg" : "text-zinc-600 hover:bg-accent/10"
          }`}
        >
          <Icon className="hidden h-4 w-4 sm:block" aria-hidden="true" />{label}
        </button>
      ))}
    </div>
  );
}

export function HomeToolbar({ children }: { children: ReactNode }) {
  return (
    <header className="flex min-w-0 items-center gap-2">
      <SourceSwitch />
      {children}
    </header>
  );
}

export const homeSearchClass = "flex h-11 min-w-0 flex-1 items-center gap-2 rounded-pill border border-hairline bg-surface/80 pl-3 text-sm text-zinc-600 transition-colors focus-within:border-accent hover:bg-surface";
export const homeTabClass = "relative h-10 flex-none px-2 text-sm font-medium text-zinc-600 transition-colors hover:text-zinc-900 aria-pressed:font-bold aria-pressed:text-accent aria-pressed:after:absolute aria-pressed:after:inset-x-2 aria-pressed:after:bottom-0 aria-pressed:after:h-[3px] aria-pressed:after:rounded-full aria-pressed:after:bg-accent";
