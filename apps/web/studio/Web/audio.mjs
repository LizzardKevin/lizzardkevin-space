// Only project sound recordings belong in the public build. Never scan a local music directory.
const files = {
  foley:'studio/Foley.wav', studioStandby:'studio/Standby.mp3', subway:'studio/subway.mp3',
  stringsSTR:'studio/STR.wav', stringsSugi:'studio/Sugi.wav',
  'stringsSTR-notes':'studio/STR-Strings.wav','stringsSugi-notes':'studio/Sugi-Strings.wav',
  cabin:'audio/clerestory-walk.mp3', knightMusic:'audio/space-gallery.mp3',
}
export {default as music} from '../records.json'
export async function soundFile(id) {
  const response=await fetch(import.meta.env.BASE_URL+files[id])
  if(!response.ok)throw Error('Missing audio '+id)
  return response.arrayBuffer()
}
export const AudioEngine = globalThis.AudioContext ?? globalThis.webkitAudioContext
export let contacts
export async function primeContacts() {
  if (!AudioEngine) return
  contacts=await soundFile('foley').catch(() => null)
}
