"use client";

import { useEffect, useRef, useState } from "react";
import type { NailFinish } from "../lib/fitting";

export type CustomNail = { hue: number; saturation: number; value: number; finish: NailFinish; density: number };

export function customHex({ hue, saturation, value }: CustomNail) {
  const chroma = value * saturation;
  const x = chroma * (1 - Math.abs((hue / 60) % 2 - 1));
  const channels = [[chroma,x,0],[x,chroma,0],[0,chroma,x],[0,x,chroma],[x,0,chroma],[chroma,0,x]];
  return "#" + channels[Math.min(5, Math.floor(hue / 60))].map(c => Math.round((c + value - chroma) * 255).toString(16).padStart(2,"0")).join("");
}

export default function CustomColorSheet({ initial, onClose, onApply, onPreview }: {
  initial: CustomNail; onClose: () => void; onApply: (color: CustomNail) => void; onPreview: (color: CustomNail) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [showFinishHelp, setShowFinishHelp] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => { onPreview(draft); }, [draft, onPreview]);
  const hex = customHex(draft);
  function select(x: number, y: number, box: DOMRect) {
    setDraft(d => ({ ...d, saturation: Math.max(0, Math.min(1, (x-box.left)/box.width)),
      value: 1-Math.max(0, Math.min(1, (y-box.top)/box.height)) }));
  }

  return (
    <dialog ref={dialog} className="custom-nail-sheet" aria-labelledby="custom-nail-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="px-5 pb-5 pt-3">
        <div aria-hidden="true" className="mx-auto mb-3 h-1 w-9 rounded-full bg-[#d7c5cb]" />
        <header className="flex items-center justify-between">
          <h2 id="custom-nail-title" className="text-lg font-bold">커스텀 컬러</h2>
          <button type="button" aria-label="커스텀 컬러 닫기" className="min-h-11 min-w-11 text-2xl" onClick={onClose}>×</button>
        </header>
        <div aria-hidden="true" className="relative mt-2 h-24 touch-none rounded-xl"
          style={{ background: `linear-gradient(to top,#000,transparent),linear-gradient(to right,#fff,hsl(${draft.hue} 100% 50%))` }}
          onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); select(e.clientX,e.clientY,e.currentTarget.getBoundingClientRect()); }}
          onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) select(e.clientX,e.clientY,e.currentTarget.getBoundingClientRect()); }}>
          <span className="pointer-events-none absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-md"
            style={{ left:`${draft.saturation*100}%`,top:`${(1-draft.value)*100}%`,backgroundColor:hex }} />
        </div>
        <input aria-label="색조" className="custom-nail-hue mt-3 w-full" type="range" min={0} max={359} value={draft.hue}
          onChange={e => setDraft({ ...draft, hue:e.currentTarget.valueAsNumber })} />
        <div className="mt-4 flex items-center justify-between gap-2">
          <label className="text-sm font-semibold" htmlFor="custom-native-color">선택한 컬러</label>
          <input id="custom-native-color" type="color" value={hex} className="h-9 w-12"
            onChange={e => {
              const [r,g,b] = [1,3,5].map(i => parseInt(e.currentTarget.value.slice(i,i+2),16)/255);
              const v=Math.max(r,g,b), c=v-Math.min(r,g,b);
              const h=!c?0:v===r?(g-b)/c:v===g?(b-r)/c+2:(r-g)/c+4;
              setDraft({...draft,hue:(h*60+360)%360,saturation:v?c/v:0,value:v});
            }} />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm" role="group" aria-label="마무리 느낌">
          <div className="mr-1 inline-flex items-center gap-1 font-semibold">
            <span>마무리 느낌</span>
            <button type="button" aria-label="마무리 느낌 설명" aria-expanded={showFinishHelp}
              aria-controls="custom-finish-help" onClick={() => setShowFinishHelp(!showFinishHelp)}
              className="inline-grid h-11 w-8 place-items-center text-base text-[#963b56]">ⓘ</button>
          </div>
          {([["syrup","시럽","손톱색이 살짝 비치는 맑은 광택"],["solid","원컬러","색이 또렷하고 균일한 기본 광택"],["matte","매트","반사광을 줄인 보송한 마무리"]] as const).map(([finish,name,description])=>(
            <button key={finish} type="button" aria-describedby={`custom-finish-${finish}`} aria-pressed={draft.finish===finish}
              className="finish-choice relative inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#e8dbe0] px-2.5 aria-pressed:border-[#bd7586] aria-pressed:bg-[#f9e6e9] aria-pressed:text-[#963b56]"
              onClick={()=>setDraft({...draft,finish})}><span aria-hidden="true" className={`finish-sample finish-sample--${finish}`} />{name}<span role="tooltip" id={`custom-finish-${finish}`} className="finish-tooltip">{description}</span></button>
          ))}
        </div>
        <dl id="custom-finish-help" hidden={!showFinishHelp} className="mt-2 rounded-xl bg-[#faf0f3] px-3 py-2 text-xs leading-relaxed text-[#59434d]">
          <div className="flex gap-2"><dt className="w-10 shrink-0 font-semibold">시럽</dt><dd>손톱색이 살짝 비치는 맑은 광택</dd></div>
          <div className="mt-1 flex gap-2"><dt className="w-10 shrink-0 font-semibold">원컬러</dt><dd>색이 또렷하고 균일한 기본 광택</dd></div>
          <div className="mt-1 flex gap-2"><dt className="w-10 shrink-0 font-semibold">매트</dt><dd>반사광을 줄인 보송한 마무리</dd></div>
        </dl>
        <label className="mt-3 block text-sm font-semibold" htmlFor="custom-density">발색 농도</label>
        <input id="custom-density" type="range" min={10} max={100} value={draft.density} className="w-full accent-[#b9617b]"
          onChange={e=>setDraft({...draft,density:e.currentTarget.valueAsNumber})} />
        <div className="flex justify-between text-xs text-[#725b60]"><span>은은하게</span><span>진하게</span></div>
        <button type="button" className="nail-next-button mt-4 min-h-12 w-full rounded-xl font-bold text-white" onClick={()=>onApply(draft)}>이 색상 적용</button>
      </div>
    </dialog>
  );
}
