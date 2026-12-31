import { useLocation, useNavigate } from "react-router-dom";
import { useState } from "react";

// On a work page the first Back press dismisses the film. Keep the same
// path, mounted reader and selected still throughout this history entry.
export function useMediaLayer(name: "screening" | "demo") {
  const location = useLocation();
  const navigate = useNavigate();
  const [inline, setInline] = useState(false);
  const { pathname, search, hash, state } = location;
  const addressed = pathname.startsWith("/works/");
  const open = addressed ? state?.mediaLayer === name : inline;
  return {
    open,
    show() {
      if (open) return;
      if (addressed) navigate({ pathname, search, hash }, { state: { ...state, mediaLayer: name } });
      else setInline(true);
    },
    close() {
      if (!open) return;
      if (addressed) navigate(-1);
      else setInline(false);
    },
  };
}
