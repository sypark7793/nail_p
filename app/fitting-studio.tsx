"use client";

import { useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { preloadNailModel } from "../lib/nail-segmentation";
import { detectNails } from "../lib/auto-nails";
import CustomColorSheet, { customHex } from "./custom-color-sheet";
import type { CustomNail } from "./custom-color-sheet";
import ReferencePicker from "./reference-picker";
import { paintNails } from "../lib/fitting";
import type { NailMask, NailShape, NailFinish, NailArt } from "../lib/fitting";

const fingerNames = ["엄지", "검지", "중지", "약지", "새끼"];
const artPhoto = (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/examples/point-art-photo.png";
const nailLabel = (mask: NailMask, index: number) => fingerNames[mask.finger ?? -1] ?? `미확인 손톱 ${index + 1}`;

const artNames: Record<NailArt, string> = { none: "베이스", french: "펄 프렌치", glitter: "오로라 글리터", ribbon: "미니 리본", marble: "로즈 마블", gradient: "핑크 그라데이션" };
const artTile = { none:[0,0], french:[1,0], glitter:[2,0], ribbon:[0,1], marble:[1,1], gradient:[2,1] } as const;

const colors = [
  ["투명", "transparent"], ["로즈 베이지", "#d99d97"],
  ["밀크 핑크", "#efd0d5"], ["라벤더", "#c8acd8"],
  ["체리", "#c0224b"], ["버건디", "#75152f"],
] as const;

export default function FittingStudio() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const photoSourceDialog = useRef<HTMLDialogElement>(null);
  const photo = useRef<ImageData | null>(null);
  const uploadVersion = useRef(0);
  const referenceInput = useRef<HTMLInputElement>(null);
  const [referenceUrl, setReferenceUrl] = useState<string | null>(null);
  const [reference, setReference] = useState<ImageData | null>(null);
  const [category, setCategory] = useState("추천");
  const [individual, setIndividual] = useState(false);
  const [perNail, setPerNail] = useState<Partial<Record<number, NailArt>>>({});
  const [targets, setTargets] = useState<number[]>([]);
  const [art, setArt] = useState<NailArt>("none");
  const [completed, setCompleted] = useState<ImageData | null>(null);
  const [artStep, setArtStep] = useState(false);
  const [ready, setReady] = useState(false);
  const [masks, setMasks] = useState<NailMask[]>([]);
  const [customOpen, setCustomOpen] = useState(false);
  const [draftCustom, setDraftCustom] = useState<CustomNail | null>(null);
  const [finish, setFinish] = useState<NailFinish>("solid");
  const [finishHelp, setFinishHelp] = useState(false);
  const [usingCustom, setUsingCustom] = useState(false);
  const [custom, setCustom] = useState<CustomNail>({ hue: 346, saturation: 0.48, value: 0.77, finish: "syrup", density: 80 });
  const [color, setColor] = useState<string>(colors[1][1]);
  const [original, setOriginal] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [shape, setShape] = useState<NailShape>("oval");
  const [adjustingLength, setAdjustingLength] = useState(false);
  const [extension, setExtension] = useState(20);
  const [detected, setDetected] = useState<number | null>(null);
  const detectedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(detectedTimer.current), []);

  useEffect(() => {
    const task = setTimeout(() => {
      // 사진 선택에서도 같은 준비 작업을 재사용한다.
      void preloadNailModel().catch(() => {});
    }, 0);
    return () => clearTimeout(task);
  }, []);

  const colorRevealStart = useRef<number | null>(null);

  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    const source = photo.current;
    if (!source || !context) return;
    const ctx = context;

    function draw(strength: number) {
      const activeCustom = draftCustom ?? (usingCustom ? custom : null);
      const tone = draftCustom ? customHex(draftCustom) : color;
      const preview = original && !draftCustom ? source : completed ?? paintNails(source!, masks, tone,
        strength * (activeCustom ? activeCustom.density / 100 : 1),
        extension / 100, shape, !adjustingLength, draftCustom?.finish ?? finish, art, reference, individual ? perNail : null);
      ctx.putImageData(preview!, 0, 0);
    }

    const start = colorRevealStart.current;
    if (start === null || original || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      draw(1);
      return;
    }
    let frame = 0;
    function reveal(now: number) {
      const progress = Math.max(0, Math.min(1, (now - start!) / 250));
      draw(1 - (1 - progress) ** 2);
      if (progress < 1) frame = requestAnimationFrame(reveal);
      else colorRevealStart.current = null;
    }
    draw(0);
    frame = requestAnimationFrame(reveal);
    return () => cancelAnimationFrame(frame);
  }, [ready, masks, color, original, extension, shape, adjustingLength, usingCustom, custom, draftCustom, finish, art, reference, completed, individual, perNail]);
  async function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 20 * 1024 * 1024) {
      setError("20 MB 이하의 이미지 파일을 선택해 주세요.");
      return;
    }
    const version = ++uploadVersion.current;
    setError("");
    setBusy(true);
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (version !== uploadVersion.current) return;
      const target = canvas.current;
      const context = target?.getContext("2d", { willReadFrequently: true });
      if (!target || !context) throw new Error();
      const scale = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight));
      target.width = Math.max(1, Math.round(image.naturalWidth * scale));
      target.height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.drawImage(image, 0, 0, target.width, target.height);
      photo.current = context.getImageData(0, 0, target.width, target.height);
      clearTimeout(detectedTimer.current);
      setShape("oval");
      setColor(colors[1][1]);
      setUsingCustom(false);
      setFinish("solid");
      setFinishHelp(false);
      setDetected(null);
      colorRevealStart.current = null;
      setExtension(20);
      setCompleted(null);
      setArtStep(false);
      setIndividual(false);
      setTargets([]);
      setPerNail({});
      setArt("none");
      setCategory("추천");
      setReference(null);
      setMasks([]);
      setOriginal(false);
      setReady(true);
      try {
        const nextPaint = () => new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
        setScanning(true);
        await nextPaint();
        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const minimumSweep = reducedMotion ? Promise.resolve() : new Promise<void>((resolve) => setTimeout(resolve, 950));
        const result = detectNails(target, photo.current).then(
          (found) => ({ found }),
          (error: unknown) => ({ error }),
        );
        const [outcome] = await Promise.all([result, minimumSweep]);
        setScanning(false);
        if ("error" in outcome) throw outcome.error;
        const found = outcome.found;
        if (version !== uploadVersion.current) return;
        colorRevealStart.current = found.length ? performance.now() : null;
        setMasks(found);
        setDetected(found.length);
        if (found.length) detectedTimer.current = setTimeout(() => setDetected(null), 1500);
        if (!found.length) setError("손톱을 자동으로 찾지 못했어요. 사진을 바꾸거나 손톱 위를 드래그해 주세요.");
      } catch {
        if (version === uploadVersion.current) setError("자동 인식을 실행할 수 없어요. 손톱 위를 드래그해 직접 맞춰 주세요.");
      }
    } catch {
      if (version === uploadVersion.current) setError("사진을 열 수 없어요. JPEG, PNG 또는 WebP 사진으로 다시 시도해 주세요.");
    } finally {
      URL.revokeObjectURL(url);
      if (version === uploadVersion.current) setBusy(false);
    }
  }

  function backFromResult() {
    setCompleted(null);
    setOriginal(false);
    setError("");
  }

  function completePreview() {
    const source = photo.current;
    if (!source || !masks.length) return;
    const result = paintNails(source, masks, color, usingCustom ? custom.density / 100 : 1,
      extension / 100, shape, true, finish, art, reference, individual ? perNail : null);
    setOriginal(false);
    setError("");
    setCompleted(result);
    window.scrollTo(0, 0);
  }

  function saveResult() {
    if (!completed) return;
    const target = document.createElement("canvas");
    target.width = completed.width;
    target.height = completed.height;
    const context = target.getContext("2d");
    if (!context) { setError("이미지를 저장하지 못했어요."); return; }
    context.putImageData(completed, 0, 0);
    target.toBlob((blob) => {
      if (!blob) { setError("이미지를 저장하지 못했어요."); return; }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "nail-fitting.png";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    }, "image/png");
  }

  function toggleTarget(index: number) {
    setTargets(previous => previous.includes(index) ? previous.filter(value => value !== index) : [...previous, index]);
  }

  function applyIndividualArt(value: NailArt) {
    setPerNail(previous => ({ ...previous, ...Object.fromEntries(targets.map(index => [index, value])) }));
    setTargets([]);
    setOriginal(false);
  }

  function returnToPhotos() {
    photo.current = null;
    setCompleted(null);
    setArtStep(false);
    setReady(false);
    setMasks([]);
    setError("");
  }

  return (
    <main className={ready ? "mx-auto max-w-lg nail-fitting-surface px-5 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:px-6" : "mx-auto max-w-xl px-5 pb-12 pt-14 sm:px-8"}>
      <header className={ready ? "grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-1" : ""}>
        {ready && <button type="button" aria-label="사진 선택으로 돌아가기" disabled={busy} onClick={() => completed ? backFromResult() : artStep ? setArtStep(false) : returnToPhotos()} className="min-h-11 justify-self-start px-2 text-xl">←</button>}
        {!ready && <p className="inline-block rounded-lg bg-[#f8e3e8] px-3 py-1.5 text-xs font-bold text-[#9d3857]">AI 네일 피팅</p>}
        <h1 className={ready ? "text-xl font-semibold tracking-tight" : "mt-3 text-[clamp(2rem,8vw,2.75rem)] leading-[1.12] font-bold tracking-[-0.045em]"}>{ready ? (completed ? "네일 피팅 완성" : artStep ? "아트 고르기" : "손톱 크기 · 컬러") : "내 손에 미리 입혀볼까요?"}</h1>
        {ready && <button type="button" disabled={busy} onClick={() => input.current?.click()} className="min-h-11 justify-self-end px-2 text-xs font-medium text-[#84334e] disabled:opacity-60">{busy ? "사진 여는 중…" : "사진 바꾸기"}</button>}
      </header>
      {!ready && <p className="mt-4 text-base leading-relaxed text-[#655d61]">손 사진 한 장으로 바로 테스트해 보세요.</p>}

      <input ref={input} type="file" accept="image/*" className="hidden" onChange={choosePhoto} />
      <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={choosePhoto} />
      <dialog ref={photoSourceDialog} aria-labelledby="photo-source-title" aria-describedby="photo-source-guide"
        className="fixed inset-x-0 bottom-0 top-auto m-0 mx-auto w-full max-w-md rounded-t-3xl bg-white px-5 pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-[#392a31] shadow-2xl backdrop:bg-black/40">
        <div className="flex items-center justify-between gap-3">
          <h2 id="photo-source-title" className="text-lg font-bold">손 사진 가져오기</h2>
          <form method="dialog"><button className="min-h-11 rounded-full px-3 text-sm text-[#65545b]">닫기</button></form>
        </div>
        <p id="photo-source-guide" className="mb-4 rounded-xl bg-[#fff2f5] px-3 py-3 text-sm leading-relaxed">
          입혀보고 싶은 손톱이 화면 안에 잘 보이게 찍어 주세요. 여러 손톱을 찍을 땐 손가락을 살짝 벌려 주세요.
        </p>
        <div className="grid gap-2">
          <button type="button" className="min-h-12 rounded-xl bg-[#84334e] px-4 font-semibold text-white"
            onClick={() => { photoSourceDialog.current?.close(); cameraInput.current?.click(); }}>카메라로 찍기</button>
          <button type="button" className="min-h-12 rounded-xl bg-[#f4e9ec] px-4 font-semibold text-[#754d59]"
            onClick={() => { photoSourceDialog.current?.close(); input.current?.click(); }}>앨범에서 고르기</button>
        </div>
      </dialog>
      <section className={`${ready ? "mt-3" : "mt-7"} relative overflow-hidden ${ready ? "nail-preview-frame rounded-[22px]" : ""}`}>
        <canvas
          ref={canvas}
          hidden={!ready}
          className={ready ? "mx-auto block aspect-square w-full object-cover object-top" : "hidden"}
          aria-label="손 사진 및 네일 미리보기"
        />
        {ready && artStep && !completed && individual && !original && !reference && photo.current && (
          <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-label="손톱 선택"
            viewBox={`0 0 ${photo.current.width} ${photo.current.height}`} preserveAspectRatio="xMidYMin slice">
            {masks.map((mask, i) => {
              const selected = targets.includes(i);
              const toggle = () => toggleTarget(i);
              return <g key={i} role="button" tabIndex={0} aria-label={nailLabel(mask, i)} aria-pressed={selected}
                className="pointer-events-auto cursor-pointer" onClick={toggle}
                onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); toggle(); } }}>
                <ellipse cx={mask.x + mask.width / 2} cy={mask.y + mask.alpha.length / mask.width / 2}
                  rx={Math.max(17, mask.width / 2)} ry={Math.max(17, mask.alpha.length / mask.width / 2)}
                  fill="transparent" stroke={selected ? "#fff" : "none"}
                  strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
              </g>;
            })}
          </svg>
        )}
        {ready && (
            <button type="button" disabled={!masks.length || busy} aria-pressed={original}
              onClick={() => setOriginal(!original)}
              className="absolute bottom-3 left-3 z-10 inline-flex min-h-11 items-center gap-2 rounded-full bg-white/90 px-4 text-sm font-semibold text-[#392a31] shadow-sm disabled:opacity-40">
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round"><path d="M8 2v12M6 4H3.5A1.5 1.5 0 0 0 2 5.5v5A1.5 1.5 0 0 0 3.5 12H6m4-8h2.5A1.5 1.5 0 0 1 14 5.5v5a1.5 1.5 0 0 1-1.5 1.5H10"/></svg>
              {original ? (completed ? "완성 보기" : "피팅 보기") : "원본 비교"}
            </button>
        )}
        {ready && busy && (
          <div className="pointer-events-none absolute inset-0" role="status">
            {scanning && <div className="nail-scan-track"><div className="nail-scan-line" /></div>}
            <span className="absolute left-3 top-3 rounded-full bg-black/75 px-3 py-1 text-sm text-white">{scanning ? "사진 스캔 중…" : "손톱을 찾는 중…"}</span>
          </div>
        )}
        {ready && !busy && detected !== null && detected > 0 && (
          <span role="status" className="nail-result-enter pointer-events-none absolute left-3 top-3 rounded-full bg-black/75 px-3 py-1 text-sm text-white">자동 인식 {detected}개</span>
        )}
        {!ready && (
          <div className="mx-auto max-w-sm">
            <div role="img" aria-label="로즈 컬러를 입힌 다섯 손가락 예시"
              className="nail-mode-art overflow-hidden rounded-[22px]" data-count="5" />
            <button type="button" disabled={busy} aria-haspopup="dialog"
              onClick={() => photoSourceDialog.current?.showModal()}
              className="mt-4 min-h-13 w-full rounded-2xl bg-linear-to-r from-[#994560] to-[#b45a73] px-5 font-semibold text-white shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#84334e] disabled:opacity-60">
              {busy ? "사진 여는 중…" : "내 손에 입혀보기"}
            </button>
          </div>
        )}
      </section>
      {error && <p role="alert" className="mt-3 text-sm text-[#96364b]">{error}</p>}

      {ready && (
        <>
          {completed ? (
            <section className="nail-options-card mt-4 rounded-[22px] p-4" aria-label="완성 결과">
              <h2 className="text-lg font-bold">내 손에 입힌 네일</h2>
              <p className="mt-1 text-sm text-[#655d61]">사진 위 원본 비교로 전후를 확인해 보세요.</p>
              <div className="mt-4 grid grid-cols-[1fr_2fr] gap-2">
                <button type="button" onClick={backFromResult}
                  className="min-h-11 rounded-xl bg-[#f4e9ec] px-3 text-sm font-semibold text-[#754d59]">아트 다시 고르기</button>
                <button type="button" onClick={saveResult}
                  className="nail-next-button min-h-11 rounded-xl px-3 text-sm font-bold text-white">이미지 저장</button>
              </div>
            </section>
          ) : artStep ? (
            <section className="nail-options-card mt-4 rounded-[22px] p-4" aria-label="아트 고르기">
              <h2 className="text-lg font-bold">포인트 아트 추가</h2>
              <div className="mt-2 flex gap-2" role="group" aria-label="포인트 아트 적용 범위">
                {[false, true].map(value => <button key={String(value)} type="button" aria-pressed={individual === value}
                  onClick={() => { setIndividual(value); if (value) setReference(null); setOriginal(false); }}
                  className="min-h-10 rounded-full bg-[#f5e9ec] px-3 text-xs font-semibold aria-pressed:bg-[#a54d69] aria-pressed:text-white">{value ? "개별 손톱" : "전체 손톱"}</button>)}
              </div>
              {individual && <p role="status" className="mt-2 text-xs text-[#655d61]">사진에서 손톱을 선택한 다음 아트를 골라 주세요. {targets.length}개 선택</p>}
              {individual && (
                <div className="mt-2 rounded-xl bg-[#fff7f9] p-3" aria-label="손톱별 적용 아트">
                  <ul className="flex flex-wrap gap-1.5">
                    {masks.map((mask, index) => ({ mask, index }))
                      .sort((a, b) => (a.mask.finger ?? 5) - (b.mask.finger ?? 5)).map(({ mask, index }) => {
                        const applied = perNail[index] ?? "none";
                        return (
                          <li key={index}><button type="button" aria-pressed={targets.includes(index)}
                            onClick={() => toggleTarget(index)}
                            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#ecdde2] bg-white py-1 pl-1.5 pr-3 text-left text-xs aria-pressed:border-[#b85f79] aria-pressed:bg-[#f9e6e9]">
                            {applied === "none" ? (
                              <span aria-hidden="true" className="mx-1 block size-6 shrink-0 rounded-full border border-[#e1cbd2]"
                                style={color === "transparent"
                                  ? { background: "repeating-conic-gradient(#fff 0% 25%, #eee 0% 50%) 0 0 / 8px 8px" }
                                  : { backgroundColor: color }} />
                            ) : (
                              <span aria-hidden="true" className="block size-8 shrink-0 rounded-lg border border-[#ecdde2] bg-[#f6e4e8]"
                                style={{ backgroundImage: "url('" + artPhoto + "')", backgroundSize: "300% 200%",
                                  backgroundPosition: `${artTile[applied][0] * 50}% ${artTile[applied][1] * 100}%` }} />
                            )}
                            <span className="font-semibold">{nailLabel(mask, index)}</span>
                            <span className={applied === "none" ? "sr-only" : "text-[#65545b]"}> · {artNames[applied]}</span>
                          </button></li>
                        );
                      })}
                  </ul>
                  <button type="button" disabled={!targets.some(index => (perNail[index] ?? "none") !== "none")}
                    onClick={() => applyIndividualArt("none")}
                    className="mt-2 min-h-9 text-xs font-semibold text-[#84334e] disabled:opacity-40">선택한 손톱 아트 지우기</button>
                </div>
              )}
              <div className="mt-3 flex flex-wrap gap-2" aria-label="아트 분류">
                {["추천","프렌치","글리터","파츠","마블","그라데이션"].map(name =>
                  <button key={name} type="button" aria-pressed={category === name}
                    onClick={() => setCategory(name)}
                    className="rounded-full bg-[#f5e9ec] px-3 py-2 text-xs font-semibold aria-pressed:bg-[#b85f79] aria-pressed:text-white">{name}</button>
                )}
              </div>
              <div className="mt-3 grid grid-cols-4 gap-2">
                {([
                  ["none", "없음 (기본)", "추천"],
                  ["french", "펄 프렌치", "프렌치"],
                  ["glitter", "오로라 글리터", "글리터"],
                  ["ribbon", "미니 리본", "파츠"],
                  ["marble", "로즈 마블", "마블"],
                  ["gradient", "핑크 그라데이션", "그라데이션"],
                ] as const).filter(([, , group], index) => category === "추천" ? index < 4 : group === category || group === "추천")
                  .map(([value, name]) => (
                    <button key={value} type="button" aria-pressed={!reference && (individual ? targets.length > 0 && targets.every(index => (perNail[index] ?? "none") === value) : art === value)}
                      disabled={individual && !targets.length}
                      onClick={() => {
                        setReference(null);
                        if (individual) {
                          applyIndividualArt(value);
                        } else setArt(value);
                        setOriginal(false);
                      }}
                      className="min-w-0 rounded-xl border border-transparent p-0.5 text-center aria-pressed:border-[#bb7486] aria-pressed:bg-[#fff1f5]">
                      <span aria-hidden="true" className="relative block aspect-square overflow-hidden rounded-[10px] bg-[#f6e4e8]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img alt="" src={artPhoto} className="pointer-events-none absolute h-[200%] w-[300%] max-w-none"
                          style={{ left: `${-100 * artTile[value][0]}%`, top: `${-100 * artTile[value][1]}%` }} />
                        {!reference && (individual ? targets.length > 0 && targets.every(index => (perNail[index] ?? "none") === value) : art === value) && <span className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-[#b85f79] text-xs font-bold text-white">✓</span>}
                      </span>
                      <span className="block px-1 py-2 text-[11px] font-semibold">{name}</span>
                    </button>
                  ))}
              </div>
              <input ref={referenceInput} type="file" accept="image/*" aria-label="참고 사진 선택" className="hidden"
                onChange={event => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file && file.type.startsWith("image/") && file.size <= 20 * 1024 * 1024) {
                    setError("");
                    setReferenceUrl(URL.createObjectURL(file));
                  } else if (file) setError("20 MB 이하의 이미지 파일을 선택해 주세요.");
                }} />
              <button type="button" onClick={() => referenceInput.current?.click()}
                className="mt-4 min-h-11 w-full rounded-xl border border-[#dfbec9] text-sm font-semibold text-[#84334e]">참고 사진으로 피팅</button>
              {reference && <p role="status" className="mt-1 text-center text-xs text-[#754d59]">참고 아트를 적용했어요.</p>}
              {referenceUrl && <ReferencePicker url={referenceUrl} onClose={() => { URL.revokeObjectURL(referenceUrl); setReferenceUrl(null); }}
                onApply={sample => { setIndividual(false); setReference(sample); setArt("none"); setOriginal(false); URL.revokeObjectURL(referenceUrl); setReferenceUrl(null); }} />}
              <button type="button" onClick={completePreview} disabled={busy || !masks.length}
                className="nail-next-button mt-4 min-h-11 w-full rounded-xl px-3 text-sm font-bold text-white disabled:opacity-50">
                완성 결과 보기 →
              </button>
              <button type="button" onClick={() => setArtStep(false)} className="mt-4 min-h-11 w-full rounded-xl bg-[#f4e9ec] font-semibold text-[#754d59]">이전</button>
            </section>
          ) : (
          <section className="nail-options-card mt-4 rounded-[22px] px-4 py-4" aria-label="네일 피팅 도구">
            <div className="space-y-3">
              <h2 className="text-lg font-bold tracking-tight">쉐입 · 길이 선택</h2>
                <div className="grid grid-cols-[1.15fr_repeat(4,minmax(0,1fr))] gap-1 text-[clamp(9px,2.7vw,13px)] sm:gap-2" role="group" aria-label="손톱 모양">
                  {([["natural", "현재 모양"], ["round", "라운드"], ["oval", "오벌"], ["almond", "아몬드"], ["square", "스퀘어"]] as const).map(([value, label]) => (
                    <button key={value} type="button" aria-pressed={shape === value}
                      disabled={busy || (value !== "natural" && !masks.some((mask) => mask.direction))}
                      className={`nail-shape-pill flex min-h-10 min-w-0 items-center justify-center gap-0.5 whitespace-nowrap rounded-full border px-0.5 py-1 leading-tight disabled:opacity-40 ${shape === value ? "border-[#bb7486] bg-[#f9e6e9] text-[#9c4d62] font-bold" : "border-transparent bg-[#f6eded] text-[#544348]"}`}
                      onClick={() => { setShape(value); if (value !== "natural") setExtension((length) => Math.max(length, 45)); setOriginal(false); }}><svg aria-hidden="true" width="15" height="20" viewBox="0 0 26 30" className="shrink-0" fill="none">
                        <path d="M3 28V17c0-4 2-6 4-7m12 0c2 1 4 3 4 7v11" stroke="#c68f98" strokeWidth="1.4" strokeLinecap="round" />
                        <path className="nail-shape-symbol" d={{
                          natural: "M7 23V12c0-4 2-7 6-7s6 3 6 7v11c0 3-3 4-6 4s-6-1-6-4Z",
                          round: "M5.5 22V13a7.5 7.5 0 0 1 15 0v9c0 3.5-3.5 5-7.5 5s-7.5-1.5-7.5-5Z",
                          oval: "M6 21C6 12 8 2 13 2s7 10 7 19c0 4-3 6-7 6s-7-2-7-6Z",
                          almond: "M5.5 21C5.5 14 10 6 13 2c3 4 7.5 12 7.5 19 0 4-3.5 6-7.5 6s-7.5-2-7.5-6Z",
                          square: "M5.5 22V5a1 1 0 0 1 1-1h13a1 1 0 0 1 1 1v17c0 3-2.5 5-7.5 5s-7.5-2-7.5-5Z",
                        }[value]} />
                      </svg>{label}</button>
                  ))}
                </div>

              <div className="flex min-h-11 items-center gap-2 text-sm">
                <label htmlFor="nail-length" className="font-semibold">길이</label>
                <span className="text-xs text-[#725b60]">현재</span>
                <input id="nail-length" type="range" min={0} max={100} step={1}
                  value={extension} aria-valuetext={extension === 20 ? "표준" : extension ? `연장 강도 ${extension}%` : "현재"}
                  disabled={busy || !masks.some((mask) => mask.direction)}
                  style={{ "--nail-length": `${extension}%` } as React.CSSProperties}
                  className="nail-length-range min-w-0 flex-1"
                  onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); setAdjustingLength(true); }}
                  onPointerUp={() => setAdjustingLength(false)}
                  onPointerCancel={() => setAdjustingLength(false)}
                  onLostPointerCapture={() => setAdjustingLength(false)}
                  onKeyUp={() => setAdjustingLength(false)}
                  onBlur={() => setAdjustingLength(false)}
                  onChange={(event) => { setExtension(event.currentTarget.valueAsNumber); setOriginal(false); }} />
                <span className="text-xs text-[#725b60]">길게</span>
              </div>
              <div className="flex items-baseline justify-between text-sm"><span className="text-base font-bold">베이스 컬러</span><span className="text-[#725b60]">{usingCustom ? "커스텀" : colors.find(([, value]) => value === color)?.[0]}</span></div>
              <div className="grid grid-cols-7 justify-items-center gap-1" aria-label="컬러 팔레트">
            {colors.map(([name, value]) => (
              <div key={value} className="flex min-w-0 flex-col items-center gap-1.5"><button type="button" aria-label={name} aria-pressed={!usingCustom && color === value}
                style={{ backgroundColor: value === "transparent" ? "#f1f0f1" : value }}
                onClick={() => { setUsingCustom(false); setColor(value); setOriginal(false); }}
                className={`nail-swatch nail-palette-chip rounded-full border border-black/15`} /><span className="whitespace-nowrap text-[10px] font-medium text-[#493b41]">{name}</span></div>
            ))}
                <div className="flex min-w-0 flex-col items-center gap-1.5"><button type="button" aria-label="커스텀" aria-pressed={usingCustom} onClick={() => setCustomOpen(true)} className="nail-swatch nail-palette-chip rounded-full bg-[#f5e8ec] text-xl leading-none text-[#92516a]" style={usingCustom ? { backgroundColor: customHex(custom), color: "white" } : undefined}>+</button><span className="text-[10px] font-medium">커스텀</span></div>
              </div>
              <div className="grid grid-cols-[auto_repeat(3,minmax(0,1fr))] items-center gap-1" role="group" aria-label="기본 마무리 느낌">
                <div className="inline-flex items-center whitespace-nowrap text-[11px] font-semibold">마무리 느낌
                  <button type="button" aria-label="기본 마무리 느낌 설명" aria-expanded={finishHelp} aria-controls="base-finish-help"
                    className="min-h-11 px-1 text-sm text-[#963b56]" onClick={() => setFinishHelp(!finishHelp)}>ⓘ</button>
                </div>
                {([["syrup","시럽"],["solid","원컬러"],["matte","매트"]] as const).map(([value, name]) => (
                  <button key={value} type="button" aria-pressed={finish === value} onClick={() => { setFinish(value); setOriginal(false); }}
                    className="inline-flex min-h-10 items-center justify-center gap-1 whitespace-nowrap rounded-full border border-[#e8dbe0] text-[11px] aria-pressed:border-[#bd7586] aria-pressed:bg-[#f9e6e9] aria-pressed:text-[#963b56]">
                    <span aria-hidden="true" className={`finish-sample finish-sample--${value} shrink-0`} />{name}
                  </button>
                ))}
              </div>
              <div id="base-finish-help" hidden={!finishHelp} className="rounded-xl bg-[#faf0f3] p-3 text-xs leading-relaxed text-[#59434d]">
                <p>시럽 · 손톱색이 비치는 맑은 광택</p>
                <p>원컬러 · 색이 또렷한 기본 광택</p>
                <p>매트 · 반사광을 줄인 보송한 마무리</p>
              </div>
              {customOpen && <CustomColorSheet initial={{ ...custom, finish }} onPreview={setDraftCustom} onClose={() => { setDraftCustom(null); setCustomOpen(false); }}
                onApply={(draft) => { setCustom(draft); setFinish(draft.finish); setDraftCustom(null); setUsingCustom(true); setColor(customHex(draft)); setOriginal(false); setCustomOpen(false); }} />}
              <div className="grid grid-cols-[1fr_2.2fr] gap-2 border-t border-[#f1e9eb] pt-3">
                <button type="button" disabled={busy} onClick={returnToPhotos}
                  className="min-h-11 rounded-xl bg-[#f4e9ec] px-2 text-sm font-bold text-[#795a63] disabled:opacity-50">이전</button>
                <button type="button" disabled={busy || !masks.length} onClick={() => { setOriginal(false); setArtStep(true); }}
                  className="nail-next-button min-h-11 rounded-xl px-2 text-sm font-bold text-white disabled:opacity-50">다음 · 아트 고르기 →</button>
              </div>
            </div>
          </section>
          )}
        </>
      )}
    </main>
  );
}
