import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import PageHeader from "../components/PageHeader";
import AcfanCommunityPanel from "../acfan/AcfanCommunityPanel";
import AcfanLoginDialog from "../acfan/AcfanLoginDialog";
import { acfanLogout, acfanMe } from "../acfan/client";

export default function CommunityPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [account, setAccount] = useState(() => acfanMe());
  const [loginOpen, setLoginOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const sync = () => setAccount(acfanMe());
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  const openPost = (id: string) => {
    navigate(`/video/community/${encodeURIComponent(id)}`, {
      state: { background: { pathname: location.pathname, search: location.search, hash: location.hash } },
    });
  };

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="A站 · AcFan"
        title="社区"
        description="广场、关注、动态与评论。"
        action={
          account.loggedIn ? (
            <button
              type="button"
              onClick={() => {
                acfanLogout();
                setAccount(acfanMe());
                setRefreshKey((key) => key + 1);
              }}
              className="rounded-pill border border-zinc-300 px-3 py-1.5 text-xs text-zinc-700 hover:bg-zinc-50"
              title={`退出 ${account.account}`}
            >
              退出
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setLoginOpen(true)}
              className="rounded-pill border border-zinc-300 px-3 py-1.5 text-xs text-zinc-800 hover:bg-zinc-50"
            >
              登录 A站
            </button>
          )
        }
      />
      <AcfanCommunityPanel
        key={refreshKey}
        account={account}
        onRequireLogin={() => setLoginOpen(true)}
        onOpenPost={openPost}
      />
      <AcfanLoginDialog
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={() => {
          setAccount(acfanMe());
          setRefreshKey((key) => key + 1);
        }}
      />
    </div>
  );
}
