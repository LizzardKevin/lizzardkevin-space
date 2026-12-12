export const ARCHIVE_EXIT_SECONDS = 0.12;
export function archiveTransition<T extends string>(
  from: T,
  to: T,
  elapsedSeconds: number,
): { visible: T; phase: "enter" | "exit" } {
  return from !== to && elapsedSeconds < ARCHIVE_EXIT_SECONDS
    ? { visible: from, phase: "exit" }
    : { visible: to, phase: "enter" };
}
