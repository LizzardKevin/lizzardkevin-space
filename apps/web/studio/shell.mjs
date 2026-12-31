import './studio.css'
document.body.insertAdjacentHTML('afterbegin',`<main id="view" aria-label="STUDIO">
<canvas id="scene" tabindex="0"></canvas>
<button hidden id="sound"></button>
<div id="busy" style="display:none"><span></span></div>
<div id="status" role="status"></div>
<div id="take" role="group" aria-label="名片操作" hidden>
 <a id="savecode" aria-label="下载动画源码" href="#" download="SPACE.html" draggable="false">
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5v13m-5-5 5 5 5-5M3 15.5v4A1.5 1.5 0 0 0 4.5 21h15a1.5 1.5 0 0 0 1.5-1.5v-4"/></svg>
 </a>
 <button id="copyimage" type="button" aria-label="复制图片">
  <svg viewBox="0 0 24 24" aria-hidden="true">
   <g class="copy"><path d="M6 15H4a1.5 1.5 0 0 1-1.5-1.5V4A1.5 1.5 0 0 1 4 2.5h9.5A1.5 1.5 0 0 1 15 4v2"/><rect x="9" y="9" width="12.5" height="12.5" rx="1.5"/></g>
   <path class="done" d="m3.5 12.5 5.5 5.4 11.5-12"/>
   <path class="failed" d="M12 4v10m0 5v.5"/>
  </svg>
 </button>
</div>
</main>`)
