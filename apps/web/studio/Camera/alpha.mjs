import * as THREE from 'three'
import {assemble} from '../Web/assemble.mjs'
import {finishes,finish} from './finish.mjs'
import {cameraBody} from './body.mjs'
import {controls} from './controls.mjs'
import {optics} from './optic.mjs'
import {wrist} from './cuff.mjs'

// All pivots are local and in metres. Apply translation along axis in the node's rest frame,
// or postmultiply the rest quaternion by a rotation about axis (radians).
export function createAlpha(pause){
 return assemble(buildAlpha(Boolean(pause)),pause)
}
function* buildAlpha(touch){
 const root=new THREE.Group()
 root.name='A7_IV'
 root.userData={model:'ILCE-7M4',units:'m',up:[0,1,0],view:[0,0,1],lens:'Carl Zeiss Planar T* 1,4/85 C/Y'}
 const paint=yield* finishes(touch)
 yield
 cameraBody(root,paint)
 yield
 controls(root,paint)
 yield
 optics(root,paint)
 yield
 wrist(root,paint)
 yield
 return yield* finish(root)
}
// The same metadata is carried by glTF extras. Works for the original and a reloaded GLB.
export function alphaNodes(model){
 const table={}
 model.traverse(o=>{const id=o.userData.alpha?.id;if(id)table[id]=o})
 return table
}
export default createAlpha
