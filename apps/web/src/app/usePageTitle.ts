import { useEffect } from "react";

export function usePageTitle(page?: string) {
  useEffect(() => {
    document.title = page ? `${page} · LizzardKevin SPACE` : "LizzardKevin SPACE";
    return () => { document.title = "LizzardKevin SPACE"; };
  }, [page]);
}
