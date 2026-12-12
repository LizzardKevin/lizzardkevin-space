import { useMemo } from "react";
import { AudioDirector } from "./AudioDirector";
import { AUDIO_PATHS } from "./audioConfig";
import { readBgmMuted } from "./bgmPreference";
import { AudioDirectorContext } from "./AudioDirectorContext";

export function AudioProvider({ children }: { children: React.ReactNode }) {
  const director = useMemo(
    () => new AudioDirector({
      ...AUDIO_PATHS,
      defaultVolumes: readBgmMuted() ? { bgm: 0 } : undefined,
    }),
    [],
  );

  return (
    <AudioDirectorContext.Provider value={director}>{children}</AudioDirectorContext.Provider>
  );
}
