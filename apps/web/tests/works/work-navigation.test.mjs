import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import vm from "node:vm";
import ts from "typescript";
import { readSourceFile } from "../helpers/projectPaths.mjs";

const source=readSourceFile("pages/works/WorkEdgeNav.tsx");
const dom=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}});
const {WorkEdgeNav}=vm.runInNewContext(dom.outputText+"\nexports;",{
  exports:{},require:id=>id==="react/jsx-runtime"?{jsx:React.createElement,jsxs:React.createElement}
    : id==="react-router-dom"?{Link:"a"}:{workRoute:key=>"/works/"+key},
});

test("both navigation placements retain readable titles, links and direction labels",()=>{
  const prev={id:"a",hint:"上一个",title:"摄影书"},next={id:"b",hint:"下一个",title:"Waterfront Complex"};
  assert.equal(WorkEdgeNav({}),null);
  for(const placement of ["edge","end"]){
    const view=WorkEdgeNav({prev,next,placement});
    assert.equal(view.props.className,"work-navigation work-navigation--"+placement);
    assert.match(view.props["aria-label"],/上一个.*下一个/);
    for(const [idx,link] of view.props.children.entries()){
      const item=link.type(link.props),work=[prev,next][idx];
      assert.equal(item.props.to,"/works/"+work.id);
      assert.equal(item.props.children[1].props.children,work.title);
    }
  }
  assert.doesNotMatch(source,/requestAnimationFrame|cipher|scramble/iu);
});
