"use client";

import { useEffect, useRef, useState } from "react";
import type { PointerEvent } from "react";
import type { Point } from "../lib/fitting";

export default function ReferencePicker({ url, onClose, onApply }: {
  url: string; onClose: () => void; onApply: (image: ImageData) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const start = useRef<Point | null>(null);
  const [area, setArea] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  function point(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)),
      y: Math.max(0, Math.min(1, (event.clientY - box.top) / box.height)) };
  }
  function apply() {
    const selected = image.current;
    if (!selected || !area || !selected.naturalWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = 96; canvas.height = 128;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.drawImage(selected, area.x * selected.naturalWidth, area.y * selected.naturalHeight,
      area.width * selected.naturalWidth, area.height * selected.naturalHeight, 0, 0, 96, 128);
    onApply(context.getImageData(0, 0, 96, 128));
  }
  return (
    <dialog ref={dialog} className="custom-nail-sheet" aria-labelledby="reference-title"
      onCancel={event => { event.preventDefault(); onClose(); }}>
      <div className="p-4">
        <header className="flex items-center justify-between gap-2">
          <h2 id="reference-title" className="text-lg font-bold">참고 사진에서 손톱 고르기</h2>
          <button type="button" onClick={onClose} className="min-h-11 px-2" aria-label="참고 사진 닫기">×</button>
        </header>
        <p className="mb-3 text-sm text-[#655d61]">손톱 끝이 위로 향한 사진에서 손톱 하나를 드래그해 주세요. 피부가 들어가지 않게 잡으면 더 자연스러워요.</p>
        <div className="relative mx-auto w-fit max-w-full touch-none select-none overflow-hidden rounded-xl"
          data-testid="reference-area"
          onPointerDown={e => { if (!e.isPrimary) return; start.current = point(e); setArea(null); e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={e => { if (!start.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const a = start.current, b = point(e);
            setArea({ x: Math.min(a.x,b.x), y: Math.min(a.y,b.y), width: Math.abs(a.x-b.x), height: Math.abs(a.y-b.y) });
          }}
          onPointerUp={() => { start.current = null; }}
          onPointerCancel={() => { start.current = null; setArea(null); }}>
          {/* 원본 픽셀 선택에는 브라우저의 이미지 디코딩을 사용한다. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img ref={image} src={url} alt="참고 네일 사진" draggable={false} className="block max-h-[48dvh] max-w-full object-contain"
            onError={onClose} />
          {area && <div className="pointer-events-none absolute border-2 border-white bg-pink-300/20 ring-1 ring-[#84334e]"
            style={{ left: area.x*100+"%", top: area.y*100+"%", width: area.width*100+"%", height: area.height*100+"%" }} />}
        </div>
        <button type="button" disabled={!area || area.width < .01 || area.height < .01}
          onClick={apply} className="nail-next-button mt-4 min-h-11 w-full rounded-xl text-sm font-semibold text-white disabled:opacity-50">내 손톱 전체에 적용</button>
      </div>
    </dialog>
  );
}
