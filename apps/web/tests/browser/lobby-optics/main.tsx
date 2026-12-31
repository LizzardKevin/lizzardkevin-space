import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { StudyStage, type Flight } from "./StudyStage";
import { LobbyTypeHover } from "../../../src/lobby/startLobbyTypeHover";
import { LOBBY_CLICK, LOBBY_FINISHES, LOBBY_HOVER, LOBBY_OUTLINES, LOBBY_RIM, LOBBY_SELECTION } from "../../../src/lobby/lobbyGlassProfiles";
import "../../../src/i18n/i18n";
import "../../../src/styles/spaceInk.css";
import "./study.css";

const hoverFields = [
  ["radius", "范围半径", 55, 210, 1, "px"],
  ["warp", "扭曲幅度", 0, 24, .5, "px"],
  ["split", "色散偏移", 0, 6, .1, "px"],
  ["period", "循环周期", 600, 5200, 50, "ms"],
] as const;
const clickFields = [
  ["duration", "扩散时长", 400, 2800, 10, "ms"],
  ["pitch", "点阵间距", 3, 12, .5, "px"],
  ["width", "波带宽度", 18, 190, 1, "px"],
  ["brightness", "发光强度", 10, 120, 1, "%"],
] as const;

type Choice = { id: string; name: string; [field: string]: string | number };
type Field = readonly [string, string, number, number, number, string];

function Panel({ title, options, index, select, fields, update, reset }: {
  title: string; options: Choice[]; index: number; select: (i: number) => void;
  fields: readonly Field[]; update: (field: string, value: number) => void; reset: () => void;
}) {
  const selected = options[index];
  return <section>
    <div className="section-title"><strong>{title}</strong><button onClick={reset} className="restore">恢复默认</button></div>
    <div className="modes" role="group" aria-label={title}>
      {options.map(({ id, name }, i) => <button key={id} aria-pressed={index === i} onClick={() => select(i)}>
        <span>{id}</span>{name}
      </button>)}
    </div>
    <div className="sliders">
      {fields.map(([key, label, min, max, step, unit]) => <label key={key}>
        <span>{label}</span><output>{selected[key]} <small>{unit}</small></output>
        <input aria-label={label} type="range" min={min} max={max} step={step} value={selected[key]}
          onChange={e => update(key, Number(e.target.value))} />
      </label>)}
    </div>
  </section>;
}

export function Study() {
  const [hover] = useState(() => new LobbyTypeHover());
  const [face, setFace] = useState(0);
  const [finish, setFinish] = useState<number>(LOBBY_SELECTION.finish);
  const [flight, setFlight] = useState<Flight>("still");
  const [angle, setAngle] = useState(0);
  const [detail, setDetail] = useState(false);
  const outline = LOBBY_OUTLINES[face];
  const [h, setH] = useState<number>(LOBBY_SELECTION.hover);
  const [c, setC] = useState<number>(LOBBY_SELECTION.click);
  const [hovers, setHovers] = useState(LOBBY_HOVER);
  const [clicks, setClicks] = useState(LOBBY_CLICK);
  const [auto, setAuto] = useState(false);
  const manual = useCallback(() => setAuto(false), []);
  const [round, setRound] = useState(0);
  const [copyLabel, setCopyLabel] = useState("复制参数");
  const dialog = useRef<HTMLDialogElement>(null);
  const current = LOBBY_FINISHES[finish].id + "  /  " + outline.id + "  /  " + hovers[h].id + " × " + clicks[c].id;

  useEffect(() => {
    hover.configure({ hover: hovers[h], click: clicks[c] });
  }, [h, c, hovers, clicks, hover]);

  useEffect(() => {
    function change(e: KeyboardEvent) {
      if (e.altKey || e.ctrlKey || e.metaKey || dialog.current?.open) return;
      if (e.key.toLowerCase() === "a") setFace(0);
      if (e.key.toLowerCase() === "b") setFace(1);
      if (/^[123]$/.test(e.key)) setFinish(Number(e.key) - 1);
    }
    window.addEventListener("keydown", change);
    return () => window.removeEventListener("keydown", change);
  }, []);

  function replay() { setAngle(0); setRound(r => r + 1); setAuto(true); }
  function rotate(value: number) { setAngle(value); setAuto(false); }
  function recipe() {
    const material = LOBBY_FINISHES[finish];
    const heading = "SPACE Ink 400  /  "+material.id+" "+material.name+"  /  "+outline.id+" "+outline.name;
    const modes: [Choice, readonly Field[]][] = [[hovers[h], hoverFields], [clicks[c], clickFields]];
    return heading+"\n"+modes.map(([chosen, fields])=>{
      return chosen.id+" "+chosen.name+"  "+fields.map(([key,label,,,,unit])=>label+" "+chosen[key]+" "+unit).join("，");
    }).join("\n");
  }

  return <>
    <StudyStage {...{hover, outline, angle, detail, auto, round, manual, finish, flight, setFlight}}/>
    <header inert={flight !== "still"}>
      <div className="brand"><svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
        {Array.from({ length: 49 }, (_, i) => {
          const d = Math.hypot(i % 7 - 3, Math.floor(i / 7) - 3);
          return d < 3.55 && (d > 2 || d < 1.3) ? <circle key={i} cx={4+i%7*4} cy={4+Math.floor(i/7)*4} r={d < 1.3 ? 1.65 : 1.34} fill="currentColor"/> : null;
        })}
      </svg><b>SPACE Ink</b><i/>材质校样</div>
      <div className="actions">
        <button className="flight" onClick={() => {
          setAngle(0);
          setDetail(false);
          setAuto(false);
          setFlight(Number(document.timeline.currentTime));
        }}>飞出与拼合</button>
        <button className="table-button" onClick={()=>dialog.current?.showModal()}>全部参数</button>
        <button className="copy" onClick={async()=>{
          try {
            await navigator.clipboard.writeText(recipe());
            setCopyLabel("已复制");
            setTimeout(()=>setCopyLabel("复制参数"),1300);
          } catch { dialog.current?.showModal(); }
        }}>{copyLabel}</button>
        <button className="play" aria-pressed={auto} onClick={()=>auto?setAuto(false):replay()}>
          <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
            {auto?<path d="M3 2h3v10H3zM8 2h3v10H8z"/>:<path d="M3 1.5L12 7 3 12.5z"/>}
          </svg>{auto?"暂停演示":"自动演示"}
        </button>
      </div>
    </header>
    <div className="tag" inert={flight !== "still"}>
      <div className="inspection">
        <div className="modes finishes" role="group" aria-label="标题材质">
          {LOBBY_FINISHES.map(({ id, name }, i) => <button key={id} aria-pressed={finish===i} onClick={()=>setFinish(i)}>
            <span>{id}</span>{name}
          </button>)}
        </div>
        <div className="modes outlines" role="group" aria-label="文字轮廓">
          {LOBBY_OUTLINES.map(({ id, name }, i) => <button key={id} aria-pressed={face===i} onClick={()=>setFace(i)}>
            <span>{id}</span>{name}
          </button>)}
        </div>
        <div className="views" role="group" aria-label="查看角度">
          {[[0,"正面"],[48,"斜侧"],[180,"背面"]].map(([degrees,name])=>
            <button key={name} aria-pressed={angle===degrees} onClick={()=>rotate(Number(degrees))}>{name}</button>)}
        </div>
        <label className="angle"><input type="range" min="0" max="180" value={angle}
          aria-label="转动字样" onChange={e=>rotate(Number(e.target.value))}/><output>{angle}°</output></label>
        <button className="detail" aria-pressed={detail} onClick={()=>setDetail(v=>!v)}>{detail?"还原":"放大"}</button>
      </div>
      <div className="hint"><b>{current}</b><small>{auto?"循环演示中，移到字旁即可接手":"按 1 / 2 / 3 换材质，A / B 换圆边"}</small></div>
    </div>
    <div className="console" inert={flight !== "still"}>
      <Panel title="悬停折射" options={hovers} fields={hoverFields} index={h} select={i=>{setH(i);replay()}}
        reset={()=>{setHovers(a=>a.map((v,i)=>i===h?LOBBY_HOVER[i]:v));replay()}}
        update={(key,n)=>setHovers(a=>a.map((v,i)=>i===h?{...v,[key]:n}:v))}/>
      <Panel title="点击点阵" options={clicks} fields={clickFields} index={c} select={i=>{setC(i);replay()}}
        reset={()=>{setClicks(a=>a.map((v,i)=>i===c?LOBBY_CLICK[i]:v));replay()}}
        update={(key,n)=>setClicks(a=>a.map((v,i)=>i===c?{...v,[key]:n}:v))}/>
    </div>
    <dialog ref={dialog}>
      <div className="section-title"><strong>全部参数</strong><button onClick={()=>dialog.current?.close()}>关闭</button></div>
      <p>SPACE Ink 400，边宽为大写字高的 {LOBBY_RIM*100}%。圆边厚度{LOBBY_OUTLINES.map(item => " "+item.id+" "+item.roll*100+"%").join("，")}。像素按 1080p 换算。</p>
      {[hovers,clicks].map((group,k)=>{
        const fields=k?clickFields:hoverFields;
        return <table key={k}><thead><tr><th>{k?"点击":"悬停"}</th>{fields.map(f=><th key={f[0]}>{f[1]}</th>)}</tr></thead>
          <tbody>{group.map((item,i)=><tr key={item.id} className={i===(k?c:h)?"chosen":""}>
            <td>{item.id} {item.name}</td>{fields.map(([key,,,,,unit])=><td key={key}>{String(Reflect.get(item,key))} {unit}</td>)}
          </tr>)}</tbody></table>
      })}
      <pre>{recipe()}</pre>
    </dialog>
  </>;
}

createRoot(document.getElementById("root")!).render(<Study/>);
