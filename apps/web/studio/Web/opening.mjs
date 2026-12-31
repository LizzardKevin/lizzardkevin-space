import { Texture, LinearFilter, SRGBColorSpace } from 'three'

// Keep the first still until a real frame arrives. Native playback controls
// the transition to stills, so buffering never cuts off a spatial change.
export function opening(id, invalidate) {
  const { port1: frames, port2: receiver } = new MessageChannel()
  let texture = null, started = false, playing = false, finished = false
  frames.onmessage = ({data}) => {
    if (!data) { finished = true; invalidate(); return }
    if (texture) texture.image.close()
    else {
      texture = new Texture()
      texture.colorSpace = SRGBColorSpace
      texture.flipY = false
      texture.minFilter = LinearFilter
      texture.generateMipmaps = false
    }
    texture.image = data
    texture.needsUpdate = true
    frames.postMessage('painted')
    invalidate()
  }
  function update(visible) {
    if (finished || playing === visible) return
    playing = visible
    if (!started) {
      started = true
      window.dispatchEvent(new CustomEvent('studio-projection-clip', {detail:{id, receiver}}))
    } else frames.postMessage(playing)
  }
  function dispose() {
    if (started && !finished) frames.postMessage('stop')
    if (!started) receiver.close()
    frames.close()
    texture?.image.close()
    texture?.dispose()
  }
  return {update, stop:()=>update(false), dispose, get finished(){return finished}, get texture(){return texture}}
}
