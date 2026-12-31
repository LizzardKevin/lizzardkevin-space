// Pick without replacement. A cancelled decode has not played and keeps its place.
export function shuffledDeck(size, random = Math.random) {
  let left = [], last = -1
  function pick() {
    if (!left.length) left = Array.from({length:size}, (_,i)=>i)
    const skip = left.length === size && last >= 0 && size > 1
    const slot = Math.floor(random() * (left.length - Number(skip)))
    return left[skip && slot >= last ? slot + 1 : slot]
  }
  function played(id) {
    const slot = left.indexOf(id)
    if (slot < 0) throw Error('只能播放本轮剩余曲目')
    left.splice(slot,1)
    last = id
    return {last, left:[...left]}
  }
  function restore(saved) {
    const valid = n => Number.isInteger(n) && n >= 0 && n < size
    if (!saved || !valid(saved.last) || !Array.isArray(saved.left) ||
        !saved.left.every(valid) || new Set([...saved.left,saved.last]).size !== saved.left.length+1) return
    last = saved.last
    left = [...saved.left]
  }
  return {pick, played, restore}
}
