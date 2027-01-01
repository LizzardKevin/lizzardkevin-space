import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'meshoptimizer/decoder'
import { unpackStudio } from '../../src/studioTransfer.ts'

export async function loadModel(touch=false) {
  const response = await fetch(import.meta.env.BASE_URL + (touch ? 'studio/touch.bin' : 'studio/desk.bin'))
  const bytes = await unpackStudio(response, touch ? (loaded,total) => {
    window.dispatchEvent(new ProgressEvent('studio-transfer', {loaded,total}))
  } : undefined)
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  return (await loader.parseAsync(bytes, '')).scene
}
