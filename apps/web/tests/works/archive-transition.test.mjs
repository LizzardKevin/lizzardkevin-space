import assert from "node:assert/strict";
import test from "node:test";
import { archiveTransition, ARCHIVE_EXIT_SECONDS } from "../../src/scroll/archiveTransition.ts";
import { readSourceFile } from "../helpers/projectPaths.mjs";

test("an archive transition leaves the old chapter in place until its fade ends",()=>{
  assert.ok(ARCHIVE_EXIT_SECONDS>0&&ARCHIVE_EXIT_SECONDS<.25);
  assert.deepEqual(archiveTransition("profile","devstories",.1),{visible:"profile",phase:"exit"});
  assert.deepEqual(archiveTransition("profile","devstories",.3),{visible:"devstories",phase:"enter"});
  assert.deepEqual(archiveTransition("profile","profile",.1),{visible:"profile",phase:"enter"});
  for(const path of ["pages/works/WorkDetailPage.tsx","pages/devstories/DevStoriesContent.tsx","scroll/primitives.tsx"]){
    assert.doesNotMatch(readSourceFile(path),/cipherFrame|AsciiText|MosaicTitle/,"Keep original text visible throughout archive transitions");
  }
});
