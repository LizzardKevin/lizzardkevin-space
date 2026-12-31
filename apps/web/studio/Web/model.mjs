import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'meshoptimizer/decoder'

export async function loadModel() {
  const response = await fetch(import.meta.env.BASE_URL + 'studio/desk.bin')
  if (!response.ok || !response.body) throw new Error('Unable to load the STUDIO assembly')
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
  const bytes = await new Response(stream).arrayBuffer()
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  return (await loader.parseAsync(bytes, '')).scene
}
