import records from '../records.json' with { type: 'json' }

// The rack and the two souvenirs play individual one-minute previews.
// No source paths or full recordings are needed by the browser.
const files = {
  objects:'studio/Objects.wav',
  foley:'studio/Foley.wav', studioStandby:'studio/Standby.mp3', subway:'studio/subway.mp3',
  stringsSTR:'studio/STR.wav', stringsSugi:'studio/Sugi.wav',
  'stringsSTR-notes':'studio/STR-Strings.wav','stringsSugi-notes':'studio/Sugi-Strings.wav',
  cabin:'studio/samples/standee.mp3', knightMusic:'studio/samples/knight.mp3',
}
export const music = records
for (const [i,[id]] of music.entries()) files[id]='studio/samples/'+String(i+1).padStart(2,'0')+'.mp3'
export function soundPath(id) {
  if (!Object.hasOwn(files,id)) throw Error('Unknown studio sound '+id)
  return files[id]
}
export async function soundFile(id) {
  const response=await fetch(import.meta.env.BASE_URL+soundPath(id))
  if(!response.ok)throw Error('Missing audio '+id)
  return response.arrayBuffer()
}
export const AudioEngine = globalThis.AudioContext ?? globalThis.webkitAudioContext
export let contacts,objectContacts
export async function primeContacts() {
  if (!AudioEngine) return
  const [main,objects]=await Promise.all([
    soundFile('foley').catch(() => null),
    soundFile('objects').catch(() => null)
  ])
  contacts=main
  objectContacts=objects
}
