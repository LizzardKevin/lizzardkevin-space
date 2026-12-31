import {MeshoptSimplifier as simplify} from 'meshoptimizer/simplifier'

// Only the triangle list changes. No vertex, normal or UV is moved. Keep
// texture seams on the records and printed parts, and avoid pruning islands.
self.onmessage=async ({data:{index,position,normal,scale,textured}})=>{
 await simplify.ready
 let normals=normal
 if(!(normal instanceof Float32Array)){
    const maximum=normal instanceof Int8Array?127:32767
    normals=new Float32Array(normal.length)
    for(let i=0;i<normal.length;i++)normals[i]=normal[i]/maximum
 }
 const limit=.00078/scale,weight=limit*.45
 const flags=textured?['ErrorAbsolute']:['ErrorAbsolute','Permissive']
 const [reduced,error]=simplify.simplifyWithAttributes(index,position,3,normals,3,
    [weight,weight,weight],null,3*Math.round(index.length*.14/3),limit,flags)
 if(reduced.length<3||reduced.length>index.length*.8)self.postMessage(null)
 else self.postMessage({index:reduced,error},[reduced.buffer])
}
