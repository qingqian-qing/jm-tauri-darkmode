import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import type { Session } from "../auth/session";
import { useSourceMode } from "../source";
import AcfanSearchPage from "./AcfanSearchPage";
import SearchPage from "./SearchPage";

export default function UnifiedSearchPage(props: {
  session: Session;
  onAuthExpired: () => void;
}) {
  const [source] = useSourceMode();
  const navigate = useNavigate();
  const location = useLocation();
  const fromPath = `${location.pathname}${location.search}`;
  const openComic = useCallback(
    (aid: string) => navigate(`/detail/${aid}`, { state: { fromPath } }),
    [fromPath, navigate],
  );

  if (source === "acfan") return <AcfanSearchPage />;
  return (
    <SearchPage
      session={props.session}
      onAuthExpired={props.onAuthExpired}
      onOpenComic={openComic}
    />
  );
}
