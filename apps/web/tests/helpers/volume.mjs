import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { publicPath } from "./projectPaths.mjs";

export function readVolume(id) {
  const data=gunzipSync(readFileSync(publicPath("volumes",id+".bin")));
  const count=data.readUInt32LE(0), pitch=data.readFloatLE(4), color=data.readUInt32LE(8);
  assert.ok(count>0 && pitch>0 && (color===0 || color===1), id);
  assert.equal(data.length,12+count*(color?14:11),id);
  for(let axis=0;axis<3;axis++){
    let min=Infinity,max=-Infinity;
    for(let i=0;i<count;i++){
      const q=data.readInt16LE(12+2*(axis*count+i));
      min=Math.min(min,q);max=Math.max(max,q);
    }
    assert.ok(max-min>0,id+" missing a spatial axis");
  }
  return {count,pitch,color};
}
