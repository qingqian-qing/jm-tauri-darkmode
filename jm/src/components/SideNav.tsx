import { NavLink } from "react-router-dom";
import { Home, MessagesSquare, Search, Settings, UserRound } from "lucide-react";

const destinations = [
  { path: "home", label: "首页", Icon: Home },
  { path: "community", label: "社区", Icon: MessagesSquare },
  { path: "search", label: "搜索", Icon: Search },
  { path: "settings", label: "设置", Icon: Settings },
];

export default function SideNav(props: {
  variant?: "sidebar" | "bottom";
  user?: { username: string; uid: unknown; level?: number; levelName?: string };
}) {
  const bottom = props.variant === "bottom";
  const { user } = props;
  return (
    <div className={bottom ? "mobile-bottom-nav fixed z-30 px-3" : "space-y-3"}>
      <nav
        aria-label="主导航"
        className={bottom
          ? "glass glass-nav mx-auto flex max-w-lg rounded-[28px] px-1 py-1.5"
          : "space-y-1 rounded-[20px] border border-hairline bg-surface/80 p-2"}
      >
        {destinations.map(({ path, label, Icon }) => (
          <NavLink
            key={path}
            to={`/home/${path}`}
            end={path === "home"}
            title={path === "search" ? "JM 漫画搜索" : label}
            className={({ isActive }) => [
              "flex min-w-0 items-center transition-colors",
              bottom ? "flex-1 flex-col gap-0.5 rounded-pill py-0.5 text-[11px]" : "h-11 gap-2 rounded-[14px] px-3 text-sm",
              isActive ? `font-semibold text-accent ${bottom ? "" : "bg-accent/10"}` : "text-zinc-600 hover:text-zinc-900",
            ].join(" ")}
          >
            {({ isActive }) => (
              <>
                <span className={bottom ? `grid h-8 w-14 place-items-center rounded-pill transition-colors ${isActive ? "bg-accent/15" : ""}` : ""}>
                  <Icon className="h-5 w-5" strokeWidth={isActive ? 2.4 : 1.8} aria-hidden="true" />
                </span>
                {path === "community" && !bottom ? "A站社区" : label}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      {!bottom && user && (
        <section aria-label="登录信息" className="flex items-start gap-3 rounded-[20px] border border-hairline bg-surface/80 p-4">
          <span className="grid h-9 w-9 flex-none place-items-center rounded-full bg-accent/10 text-accent"><UserRound size={18} /></span>
          <div className="min-w-0 space-y-1 text-xs text-zinc-600">
            <div className="truncate text-sm font-semibold text-zinc-900">{user.username}</div>
            <div className="truncate">UID：{String(user.uid)}</div>
            <div className="break-words">{user.level != null && `LV${user.level} `}{user.levelName}</div>
          </div>
        </section>
      )}
    </div>
  );
}
