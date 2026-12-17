import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import type { Session } from "../auth/session";
import SourceSwitch from "../components/SourceSwitch";
import { useSourceMode } from "../source";
import HomePage from "./HomePage";
import VideoHomePage from "./VideoHomePage";

export default function SourceHomePage(props: {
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

  return (
    <div className="flex flex-col gap-4">
      <SourceSwitch />
      {source === "acfan" ? (
        <VideoHomePage />
      ) : (
        <HomePage
          session={props.session}
          onAuthExpired={props.onAuthExpired}
          onOpenComic={openComic}
        />
      )}
    </div>
  );
}
