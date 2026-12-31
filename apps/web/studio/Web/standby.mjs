// An independent loop on the master bus, never a record on the deck or a VU input.
export function standby(ctx, master, bytes) {
 const gain = ctx.createGain()
 gain.gain.value = 0
 gain.connect(master)
 let buffer, voice, start = 0, offset = 0, stop = Infinity, target = 0
 const position = () => voice ? (Math.min(stop, ctx.currentTime) - start) % buffer.duration : offset

 function move(level, seconds) {
    const t = ctx.currentTime
    const f = gain.gain
    const current = f.value
    f.cancelScheduledValues(t)
    f.setValueAtTime(current, t)
    f.linearRampToValueAtTime(level, t + seconds)
    if (level === 0) {
       if (!voice) return
       stop = t + seconds
       voice.stop(stop)
       return
    }
    if (voice && stop === Infinity) return
    // A second tap can reverse a fade before the scheduled stop. Transfer
    // the running playhead at the same sample, keeping the gain continuous.
    if (voice) {
       offset = position()
       voice.stop(t)
    }
    const source = ctx.createBufferSource()
    voice = source
    start = t - offset
    stop = Infinity
    source.buffer = buffer
    source.loop = true
    source.connect(gain)
    source.onended = () => {
       source.disconnect()
       if (voice !== source) return
       offset = position()
       voice = null
    }
    source.start(t, offset)
 }
 function mix(record, nearby) {
    const level = record ? 0 : nearby ? .016 : .072
    if (level === target) return
    target = level
    if (buffer) move(level, record ? 1.35 : nearby ? .22 : 2.35)
 }
 bytes.then(data=>ctx.decodeAudioData(data)).then(audio => {
    buffer = audio
    if (target) move(target, 2.35)
 }).catch(()=>{})
 return { mix, get playing(){return !!voice}, get position(){return position()} }
}
