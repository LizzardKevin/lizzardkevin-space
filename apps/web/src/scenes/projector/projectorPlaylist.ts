export type ProjectorPlaylistTarget = { index: number; position: number };

/**
 * A shuffled bag supplies each forward cycle. History makes Q and E retrace
 * visited photos while keeping the next new photo reserved for preloading.
 */
export function createProjectorPlaylist(count: number, random = Math.random, exhibitSlides = 0) {
  const failed = new Set<number>();
  const history: number[] = [];
  let remaining: number[] = [];
  let position = -1;

  function refill(avoid: number | undefined) {
    remaining = Array.from({ length: count }, (_, index) => index).filter((index) => !failed.has(index));
    // After a wheel selection, project its drawings first, then the photography collection.
    const firstPhoto = remaining.filter(index => index < exhibitSlides).length;
    for (let i = remaining.length - 1; i > firstPhoto; i -= 1) {
      const j = firstPhoto + Math.floor(random() * (i + 1 - firstPhoto));
      [remaining[i], remaining[j]] = [remaining[j], remaining[i]];
    }
    if (remaining.length > 1 && remaining[0] === avoid) {
      [remaining[0], remaining[1]] = [remaining[1], remaining[0]];
    }
  }

  function takeNew(avoid: number | undefined) {
    if (remaining.length === 0) refill(avoid);
    if (remaining.length === 1 && remaining[0] === avoid) return null;
    return remaining.shift() ?? null;
  }

  function next(): ProjectorPlaylistTarget | null {
    if (position + 1 < history.length) {
      return { index: history[position + 1], position: position + 1 };
    }
    const index = takeNew(history[position]);
    if (index === null) return null;
    history.push(index);
    return { index, position: history.length - 1 };
  }

  function previous(): ProjectorPlaylistTarget | null {
    return position > 0 ? { index: history[position - 1], position: position - 1 } : null;
  }

  function commit(target: ProjectorPlaylistTarget) {
    if (history[target.position] !== target.index) return;
    position = target.position;
    const excess = Math.min(Math.max(0, history.length - count * 2), position);
    if (excess > 0) {
      history.splice(0, excess);
      position -= excess;
    }
  }

  function reject(target: ProjectorPlaylistTarget) {
    failed.add(target.index);
    remaining = remaining.filter((index) => index !== target.index);
    if (history[target.position] === target.index && target.position !== position) {
      history.splice(target.position, 1);
      if (target.position < position) position -= 1;
    }
  }

  return { next, previous, commit, reject };
}
