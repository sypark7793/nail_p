"use client";

import { useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { preloadNailModel } from "../lib/nail-segmentation";
import { detectNails } from "../lib/auto-nails";
import CustomColorSheet, { customHex } from "./custom-color-sheet";
import type { CustomNail } from "./custom-color-sheet";
import ReferencePicker from "./reference-picker";
import { paintNails } from "../lib/fitting";
import { planAiFinish } from "../lib/ai-finish-plan";
import { requestAiFinishPlan } from "../lib/supabase/ai-finish";
import { editSyrupNails } from "../lib/supabase/ai-finish";
import type { NailMask, NailShape, NailFinish, NailArt } from "../lib/fitting";

const fingerNames = ["엄지", "검지", "중지", "약지", "새끼"];

function AiFinishEdit({ apply }: { apply: (signal: AbortSignal) => Promise<void> }) {
  const active = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => () => active.current?.abort(), []);
  async function run() {
    if (active.current) return;
    if (!window.confirm("손 사진과 손톱 마스크를 Supabase를 통해 OpenAI에 보내 보정할까요?")) return;
    const controller = new AbortController();
    active.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 100000);
    setBusy(true);
    setMessage("");
    try {
      await apply(controller.signal);
      if (!controller.signal.aborted) setMessage("보정 결과를 저장할 수 있어요.");
    } catch (error) {
      setMessage(controller.signal.aborted ? "보정 응답이 늦어졌어요." : error instanceof Error ? error.message : "보정하지 못했어요.");
    } finally {
      window.clearTimeout(timeout);
      active.current = null;
      setBusy(false);
    }
  }
  return <div><button type="button" disabled={busy} onClick={run} className="min-h-11 px-2 text-xs font-semibold text-[#84334e]">{busy ? "보정 중…" : "AI 보정 실행"}</button>
    {message && <p role="status" className="text-xs">{message}</p>}
  </div>;
}

function AiFinishPlanCheck({ visibleNails }: { visibleNails: number }) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function check() {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    setMessage("");
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    try {
      const plan = await requestAiFinishPlan(visibleNails, controller.signal);
      setMessage(`손톱 ${plan.visibleNails}개 · 포인트 최대 ${plan.focalNails}개. 사진은 전송하지 않았어요.`);
    } catch (error) {
      setMessage(controller.signal.aborted ? "응답이 늦어졌어요. 다시 시도해 주세요."
        : error instanceof Error ? error.message : "보정 계획을 확인하지 못했어요.");
    } finally {
      window.clearTimeout(timeout);
      active.current = null;
      setPending(false);
    }
  }

  return <div className="min-w-0">
    <button type="button" disabled={pending} onClick={check} className="min-h-10 rounded-lg px-2 text-xs font-semibold text-[#84334e] disabled:opacity-60">
      {pending ? "확인 중…" : "보정 계획 확인 (테스트)"}
    </button>
    {message && <p role="status" className="text-xs text-[#65545b]">{message}</p>}
  </div>;
}
const monthlyPhoto = (name: string) => (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/examples/monthly-" + name + ".png";
const monthlyCategories = ["전체", "인기", "뉘앙스", "프렌치", "글램", "러블리", "힙·키치", "캐릭터"];
const monthlyDesigns: { name: string; color: string; art: NailArt; categories: string[]; thumbnail?: string; accents?: Partial<Record<number, NailArt>> }[] = [
  { name: "시럽 리본 뉘앙스", color: "#e9afa9", art: "ribbon", categories: ["인기", "뉘앙스", "러블리"], thumbnail: monthlyPhoto("syrup-ribbon"), accents: { 1: "glitter", 2: "ribbon", 3: "marble" } },
  { name: "로즈 스타 글로우", color: "#bf7887", art: "glitter", categories: ["인기", "글램", "러블리"], thumbnail: monthlyPhoto("rose-star"), accents: { 0: "gradient", 1: "glitter", 3: "glitter", 4: "glitter" } },
  { name: "버건디 실버 마블", color: "#75152f", art: "glitter", categories: ["인기", "글램", "뉘앙스"], thumbnail: monthlyPhoto("burgundy-silver"), accents: { 0: "glitter", 1: "marble", 2: "glitter", 3: "gradient", 4: "glitter" } },
  { name: "민트 도트 뉘앙스", color: "#a7d8cd", art: "glitter", categories: ["뉘앙스", "글램", "힙·키치"], thumbnail: monthlyPhoto("mint-dot"), accents: { 1: "glitter", 3: "marble" } },
  { name: "로즈 펄 프렌치", color: "#efd0d5", art: "french", categories: ["인기", "프렌치", "러블리"],
    thumbnail: (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/examples/monthly-rose-pearl-french.png" },
  { name: "플럼 오로라", color: "#946381", art: "glitter", thumbnail: monthlyPhoto("plum"), categories: ["인기", "글램"], accents: { 0: "glitter", 2: "glitter", 4: "glitter" } },
  { name: "피치 선셋", color: "#e6a086", art: "gradient", thumbnail: monthlyPhoto("peach"), categories: ["뉘앙스", "러블리"] },
  { name: "블루 미스트 프렌치", color: "#a7c7de", art: "french", thumbnail: monthlyPhoto("blue"), categories: ["프렌치", "힙·키치"], accents: { 0: "french", 1: "french", 2: "glitter", 3: "french", 4: "french" } },
  { name: "체리 벨벳", color: "#9a294a", art: "ribbon", thumbnail: monthlyPhoto("cherry"), categories: ["글램", "러블리"], accents: { 1: "glitter", 3: "ribbon" } },
  { name: "라일락 마블", color: "#c1a8d5", art: "marble", thumbnail: monthlyPhoto("lilac"), categories: ["뉘앙스", "힙·키치"], accents: { 0: "marble", 2: "marble", 4: "marble" } },
  { name: "샴페인 글로우", color: "#d7b28d", art: "glitter", thumbnail: monthlyPhoto("champagne"), categories: ["인기", "글램"] },
];
const artPhoto = (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/examples/point-art-photo.png";
const nailLabel = (mask: NailMask, index: number) => fingerNames[mask.finger ?? -1] ?? `미확인 손톱 ${index + 1}`;

const artNames: Record<NailArt, string> = { none: "베이스", french: "펄 프렌치", glitter: "오로라 글리터", ribbon: "미니 리본", marble: "로즈 마블", gradient: "핑크 그라데이션" };
const artTile = { none:[0,0], french:[1,0], glitter:[2,0], ribbon:[0,1], marble:[1,1], gradient:[2,1] } as const;

function DesignFan({ thumbnails }: { thumbnails: readonly { src: string; position?: string }[] }) {
  return (
    <span aria-hidden="true" className="design-choice-fan">
      {thumbnails.slice(0, 3).map(({ src, position }, index) => (
        <span className="design-choice-thumb" key={index}
          style={{ backgroundImage: `url("${src}")`, backgroundSize: position ? "300% 200%" : "cover", backgroundPosition: position ?? "center" }} />
      ))}
    </span>
  );
}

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
  const [chooseDesignMode, setChooseDesignMode] = useState(true);
  const [monthly, setMonthly] = useState(false);
  const [monthlyExpanded, setMonthlyExpanded] = useState(false);
  const [monthlyCategory, setMonthlyCategory] = useState("전체");
  const [monthlyLoading, setMonthlyLoading] = useState(false);
  const monthlyDrag = useRef<number | null>(null);
  const [designDraft, setDesignDraft] = useState<number | null>(null);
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
  const [waitingForCamera, setWaitingForCamera] = useState(false);
  useEffect(() => {
    const field = cameraInput.current;
    const cancel = () => setWaitingForCamera(false);
    field?.addEventListener("cancel", cancel);
    return () => field?.removeEventListener("cancel", cancel);
  }, []);

  function openCamera() {
    photoSourceDialog.current?.close();
    setWaitingForCamera(true);
    cameraInput.current?.click();
  }

  async function withPhotoTimeout<T>(task: Promise<T>, ms: number, message: string): Promise<T> {
    let timer: number | undefined;
    try {
      return await Promise.race([task, new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error(message)), ms);
      })]);
    } finally {
      window.clearTimeout(timer);
    }
  }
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

  const scanScreen = ready && chooseDesignMode && (busy || detected !== null && detected > 0);
  const designChoice = ready && chooseDesignMode && !scanScreen && masks.length > 0;
  const designLayout = scanScreen || designChoice;

  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    const source = photo.current;
    if (!source || !context) return;
    const ctx = context;

    function draw(strength: number) {
      const activeCustom = draftCustom ?? (usingCustom ? custom : null);
      const tone = draftCustom ? customHex(draftCustom) : color;
      const preview = designLayout || (original && !draftCustom) ? source : completed ?? (monthly ? source
        : paintNails(source!, masks, tone,
        strength * (activeCustom ? activeCustom.density / 100 : 1),
        extension / 100, shape, !adjustingLength, draftCustom?.finish ?? finish, art, reference, individual ? perNail : null));
      ctx.putImageData(preview!, 0, 0);
    }

    const start = colorRevealStart.current;
    if (designChoice || start === null || original || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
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
  }, [ready, masks, color, original, extension, shape, adjustingLength, usingCustom, custom, draftCustom, finish, art, reference, completed, individual, perNail, artStep, monthly, designDraft, designChoice, designLayout]);
  async function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setWaitingForCamera(false);
    event.target.value = "";
    if (!file) return;
    const imageType = file.type.startsWith("image/") || (!file.type || file.type === "application/octet-stream")
      && /\.(jpe?g|png|webp|heic|heif|avif)$/i.test(file.name);
    if (!imageType || file.size > 20 * 1024 * 1024) {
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
      await withPhotoTimeout(image.decode(), 12000, "사진을 여는 데 시간이 너무 오래 걸렸어요.");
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
      setChooseDesignMode(true);
      setMonthly(false);
      setMonthlyCategory("전체");
      setMonthlyExpanded(false);
      setDesignDraft(null);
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
        const nextPaint = () => new Promise<void>((resolve) => {
          // 카메라에서 돌아올 때 브라우저가 화면 갱신을 늦춰도 인식을 시작한다.
          const fallback = window.setTimeout(resolve, 250);
          requestAnimationFrame(() => requestAnimationFrame(() => {
            window.clearTimeout(fallback);
            resolve();
          }));
        });
        setScanning(true);
        await nextPaint();
        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const minimumSweep = (reducedMotion ? Promise.resolve() : new Promise<void>((resolve) => setTimeout(resolve, 950)))
          .then(() => { if (version === uploadVersion.current) setScanning(false); });
        const work = document.createElement("canvas");
        work.width = target.width;
        work.height = target.height;
        work.getContext("2d")?.putImageData(photo.current, 0, 0);
        const result = withPhotoTimeout(detectNails(work, photo.current), 25000,
          "손톱 인식이 지연됐어요. 손톱이 잘 보이는 사진으로 다시 시도해 주세요.").then(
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
        if (found.length) detectedTimer.current = setTimeout(() => setDetected(null), 750);
      } catch {
        if (version === uploadVersion.current) setError("손톱 인식을 완료하지 못했어요. 사진을 다시 선택해 주세요.");
      }
    } catch {
      if (version === uploadVersion.current) setError("사진을 열지 못했어요. 앨범에서 JPEG, PNG 또는 WebP 사진으로 다시 시도해 주세요.");
    } finally {
      URL.revokeObjectURL(url);
      if (version === uploadVersion.current) { setScanning(false); setBusy(false); }
    }
  }

  function backFromResult() {
    setCompleted(null);
    setOriginal(false);
    setError("");
  }

  function designAccents(design: (typeof monthlyDesigns)[number]) {
    const accents = design.accents;
    if (!accents) return null;
    return Object.fromEntries(masks.flatMap((mask, index) => {
      const art = mask.finger === undefined ? undefined : accents[mask.finger];
      return art ? [[index, art]] : [];
    }));
  }

  async function applyMonthlyDesign() {
    const source = photo.current;
    if (designDraft === null || !source || monthlyLoading) return;
    const design = monthlyDesigns[designDraft];
    const accents = designAccents(design);
    setMonthlyLoading(true);
    setOriginal(false);
    setError("");
    try {
      await new Promise(resolve => window.setTimeout(resolve, 120));
      setCompleted(paintNails(source, masks, design.color, 1, 0, "natural", true,
        design.art === "ribbon" ? "syrup" : "solid", accents ? "none" : design.art, null, accents));
    } catch {
      setError("디자인을 입히지 못했어요. 다시 시도해 주세요.");
    } finally {
      setMonthlyLoading(false);
    }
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

  function saveResult(share = false) {
    if (!completed) return;
    const target = document.createElement("canvas");
    target.width = completed.width;
    target.height = completed.height;
    const context = target.getContext("2d");
    if (!context) { setError("이미지를 저장하지 못했어요."); return; }
    context.putImageData(completed, 0, 0);
    target.toBlob(async (blob) => {
      if (!blob) { setError("이미지를 저장하지 못했어요."); return; }
      if (share) {
        const files = [new File([blob], "nail-fitting.png", { type: "image/png" })];
        if (!navigator.canShare?.({ files })) { setError("이 브라우저에서는 바로 공유할 수 없어요. 결과를 저장해 공유해 주세요."); return; }
        try { await navigator.share({ files }); }
        catch (error) { if (!(error instanceof DOMException && error.name === "AbortError")) setError("결과를 공유하지 못했어요."); }
        return;
      }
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

  function returnToDesignChoice() {
    setChooseDesignMode(true);
    setArtStep(false);
    setMonthly(false);
    setDesignDraft(null);
    setOriginal(false);
  }

  function goBack() {
    if (monthlyLoading) return;
    if (monthly) { backFromResult(); setMonthlyExpanded(false); returnToDesignChoice(); }
    else if (completed) backFromResult();
    else if (monthly || !artStep && !chooseDesignMode && masks.length) returnToDesignChoice();
    else if (artStep) setArtStep(false);
    else returnToPhotos();
  }

  return (
    <main className={monthly ? "design-choice nail-monthly" : designLayout ? "design-choice" : ready ? "mx-auto max-w-lg nail-fitting-surface px-5 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:px-6" : "nail-entry"}>
      <header className={designLayout || monthly ? "design-choice-header grid grid-cols-[1fr_auto_1fr] items-center gap-2" : ready ? "grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-1" : ""}>
        {ready && <button type="button" aria-label="이전 화면" disabled={busy} onClick={goBack} className="min-h-11 justify-self-start px-2 text-xl">←</button>}
        {ready && <h1 className={designLayout || monthly ? "text-[18px] font-bold tracking-tight" : "text-xl font-semibold tracking-tight"}>{scanScreen ? "손톱 인식" : monthly ? "이달의 디자인" : completed ? "네일 피팅 완성" : artStep ? "아트 고르기" : chooseDesignMode && masks.length ? "디자인 고르기" : "손톱 크기 · 컬러"}</h1>}
        {monthly ? <button type="button" aria-label="디자인 전체보기" aria-expanded={monthlyExpanded} disabled={monthlyLoading}
          className="nail-glass nail-press grid size-11 place-items-center justify-self-end !border-[#E5E7EB]" onClick={() => setMonthlyExpanded(!monthlyExpanded)}>
          <svg aria-hidden="true" width="19" height="19" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4">{[3,11].flatMap(x => [3,11].map(y => <rect key={x+":"+y} x={x} y={y} width="6" height="6" rx="1.4" />))}</svg>
        </button> : ready && <button type="button" disabled={busy} aria-haspopup="dialog" aria-label="사진 바꾸기"
          onClick={() => photoSourceDialog.current?.showModal()}
          className={`grid size-11 place-items-center justify-self-end rounded-full border disabled:opacity-60 ${designChoice ? "border-[#e5e7eb] bg-white/70 text-[#111111]" : "border-[#ead1da] bg-[#fff7fa] text-[#84334e] shadow-sm"}`}>
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M8 5.5 9.5 3.5h5L16 5.5h3a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2z" />
            <circle cx="12" cy="13" r="3.5" />
          </svg>
        </button>}
      </header>

      <input ref={input} type="file" accept="image/*" className="hidden" onChange={choosePhoto} />
      <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={choosePhoto} />
      <dialog ref={photoSourceDialog} aria-labelledby="photo-source-title" aria-describedby="photo-source-guide"
        className="nail-photo-dialog fixed inset-x-0 bottom-0 top-auto z-50 m-0 mx-auto max-h-[100dvh] w-full max-w-lg overflow-y-auto rounded-t-[28px] bg-white px-6 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))] text-[#111111] shadow-2xl backdrop:bg-black/40 backdrop:backdrop-blur-sm">
        <div aria-hidden="true" className="mx-auto mb-3 h-1 w-10 rounded-full bg-neutral-200" />
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id="photo-source-title" className="text-[18px] font-bold tracking-tight">손 사진 가져오기</h2>
          <form method="dialog">
            <button type="submit" className="flex min-h-11 cursor-pointer items-center gap-1 rounded-lg px-2 text-sm text-[#8e8e93] hover:text-[#555]">
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"><path d="m4 4 8 8m0-8-8 8"/></svg>
              닫기
            </button>
          </form>
        </div>
        <div id="photo-source-guide" className="mb-5 flex items-start gap-2.5 rounded-2xl border border-[#F2E1E4] bg-[#FDF5F6] p-4">
          <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="mt-0.5 shrink-0 text-[#9E4B64]"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01" strokeLinecap="round"/></svg>
          <p className="text-[13px] leading-[1.5] font-medium break-keep text-[#4A4A4A]">
            <span className="block">입혀보고 싶은 손톱이 화면 안에 잘 보이게 찍어 주세요.</span>
            <span className="block">여러 손톱을 찍을 땐 손가락을 살짝 벌려 주세요.</span>
          </p>
        </div>
        <div className="grid gap-3">
          <button type="button" className="nail-press flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#191517] px-4 font-semibold text-white hover:bg-[#252023]"
            onClick={openCamera}>
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"><path d="M8 5.5 9.5 3.5h5L16 5.5h3a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2z"/><circle cx="12" cy="13" r="3.5"/></svg>
            카메라로 찍기
          </button>
          <button type="button" className="nail-press flex h-14 w-full items-center justify-center gap-2 rounded-2xl border border-[#E5E5EA] bg-[#F5F5F7] px-4 font-semibold text-[#111111] hover:bg-[#ECECEF]"
            onClick={() => { photoSourceDialog.current?.close(); input.current?.click(); }}>
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m4 18 5-5 3 3 4-5 5 5"/></svg>
            앨범에서 고르기
          </button>
        </div>
      </dialog>
      <section className={designLayout || monthly ? "design-choice-photo relative overflow-hidden" : ready ? "nail-preview-frame relative mt-3 overflow-hidden rounded-[22px]" : "nail-entry-hero"}>
        <canvas
          ref={canvas}
          hidden={!ready}
          className={designLayout || monthly ? "absolute inset-0 block h-full w-full" : ready ? "mx-auto block aspect-square w-full object-cover object-top" : "hidden"}
          aria-label="손 사진 및 네일 미리보기"
        />
        {ready && artStep && !completed && !monthly && individual && !original && !reference && photo.current && (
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
        {ready && !designLayout && (!monthly || (completed && !monthlyLoading)) && (
            <button type="button" disabled={!masks.length || busy} aria-pressed={original}
              onClick={() => setOriginal(!original)}
              className={`absolute z-10 inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold shadow-sm disabled:opacity-40 ${monthly ? "nail-glass nail-press bottom-9 left-4 text-[#111]" : "bottom-3 left-3 bg-white/90 text-[#392a31]"}`}>
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={designChoice ? "m16 3 4 4-4 4M20 7H4m4 6-4 4 4 4m-4-4h16" : "M12 3v18M9 6H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h4m6-12h4a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-4"}/></svg>
              {original ? (completed ? "완성 보기" : "피팅 보기") : "원본 비교"}
            </button>
        )}
        {monthlyLoading && <div role="status" className="nail-monthly-loading"><span>손톱에 입히는 중…</span></div>}
        {scanScreen && scanning && <div aria-hidden="true" className="pointer-events-none absolute inset-0"><div className="nail-scan-track"><div className="nail-scan-line" /></div></div>}
        {!ready && (
          <>
            <div role="img" aria-label="로즈 컬러를 입힌 다섯 손가락 예시" className="nail-entry-image" />
          </>
        )}
      </section>
      {!ready && (
          <section className="nail-mobile-sheet" aria-labelledby="nail-entry-title">
            <span className="nail-mobile-badge">
              <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2c1.2 6 4 8.8 10 10-6 1.2-8.8 4-10 10-1.2-6-4-8.8-10-10 6-1.2 8.8-4 10-10Z"/></svg>
              AI 네일 피팅
            </span>
            <h1 id="nail-entry-title" className="mt-3 text-[clamp(32px,9vw,42px)] leading-[1.06] font-bold tracking-[-0.045em] text-[#111]">내 손에 미리<br />입혀볼까요?</h1>
            <p className="mt-3 text-sm text-[#6B7280]">손 사진 한 장으로 바로 테스트해 보세요.</p>
            <button type="button" disabled={busy} aria-haspopup="dialog"
              onClick={() => photoSourceDialog.current?.showModal()}
              className="relative mt-6 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#191517] px-8 font-semibold text-white shadow-md transition-transform active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9E4B64] disabled:opacity-60 motion-reduce:transition-none">
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"><path d="M8 5.5 9.5 3.5h5L16 5.5h3a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2z"/><circle cx="12" cy="13" r="3.5"/></svg>
              {busy ? "사진 여는 중…" : "내 손에 입혀보기"}
              <span aria-hidden="true">→</span>
            </button>
            {error && <p role="alert" className="mt-3 text-sm text-[#96364b]">{error}</p>}
          </section>
      )}
      {(waitingForCamera || busy && !scanScreen) && (
        <p role="status" className="mx-5 my-2 rounded-xl border border-[#F0DFE3] bg-[#FCF2F2] px-3 py-2 text-sm text-[#654650]">
          {waitingForCamera ? "촬영 사진을 기다리는 중이에요. 돌아온 뒤에도 그대로라면 앨범에서 같은 사진을 골라 주세요."
            : "사진을 받았어요. 여는 중이에요…"}
        </p>
      )}
      {ready && error && <p role="alert" className="mt-3 text-sm text-[#96364b]">{error}</p>}

      {ready && (
        <>
          {scanScreen ? (
            <section className="nail-mobile-sheet min-h-60" role="status">
              <h2 className="flex items-center gap-2 text-xl font-bold">
                {busy && <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-[#9e4b64] border-r-transparent motion-reduce:animate-none" />}
                {!busy ? `손톱 ${detected}개를 찾았어요` : scanning ? "손톱을 찾는 중…" : "손톱 영역을 확인하는 중…"}
              </h2>
              <p className="mt-2 text-sm text-[#6b7280]">{busy ? "인식이 끝나면 디자인을 고를 수 있어요." : "곧 디자인을 고를 수 있어요."}</p>
            </section>
          ) : monthly ? (
            <section aria-label="이달의 디자인 목록" aria-busy={monthlyLoading}
              className={`nail-mobile-sheet nail-monthly-sheet ${monthlyExpanded ? "nail-monthly-sheet--expanded" : ""}`}>
              <button type="button" aria-label={monthlyExpanded ? "목록 접기" : "목록 펼치기"} aria-expanded={monthlyExpanded} disabled={monthlyLoading}
                className="mx-auto grid h-8 w-18 touch-none place-items-center"
                onPointerDown={event => { monthlyDrag.current = event.clientY; event.currentTarget.setPointerCapture(event.pointerId); }}
                onPointerUp={event => { if (monthlyDrag.current !== null && Math.abs(event.clientY - monthlyDrag.current) > 24) {
                  setMonthlyExpanded(event.clientY < monthlyDrag.current); return;
                } monthlyDrag.current = null; }}
                onClick={() => { if (monthlyDrag.current === null) setMonthlyExpanded(value => !value); monthlyDrag.current = null; }}>
                <span aria-hidden="true" className="h-1 w-10 rounded-full bg-[#D9D9DD]" />
              </button>
              <div className="nail-monthly-fade">
                <div className="nail-monthly-chips" role="group" aria-label="디자인 분류">
                  {monthlyCategories.map(item => <button key={item} type="button" disabled={monthlyLoading} aria-pressed={monthlyCategory === item}
                    onClick={() => setMonthlyCategory(item)}
                    className="nail-press shrink-0 rounded-full bg-[#F5F5F7] px-4 py-1.5 text-[13px] font-medium whitespace-nowrap text-[#4A4A4A] aria-pressed:bg-[#191517] aria-pressed:text-white">{item}</button>)}
                </div>
              </div>
              <div className={monthlyExpanded ? "min-h-0 overflow-y-auto" : "nail-monthly-fade"}>
                <div className={monthlyExpanded ? "nail-monthly-cards grid grid-cols-2" : "nail-monthly-cards nail-monthly-carousel"} key={monthlyCategory}>
                  {monthlyDesigns.map((design, index) => (monthlyCategory === "전체" || design.categories.includes(monthlyCategory)) && (
                    <button key={design.name} type="button" disabled={monthlyLoading} aria-pressed={designDraft === index}
                      onClick={() => { if (designDraft !== index) setCompleted(null); setDesignDraft(index); setOriginal(false); setMonthlyExpanded(false); setError(""); }}
                      className="nail-monthly-card nail-press min-w-0">
                      <span className="nail-monthly-tips" aria-hidden="true">
                        {design.thumbnail ? <span className="absolute inset-0 bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url("${design.thumbnail}")` }} /> :
                          fingerNames.map((finger, i) => {
                            const art = design.accents ? design.accents[i] ?? "none" : design.art;
                            return <span key={finger} className="nail-monthly-tip" style={{ backgroundColor: design.color }}>
                              {art === "ribbon" ? "⋈" : art === "glitter" ? "✧" : art === "french" ? <span className="nail-monthly-french" /> : art === "marble" ? <span className="nail-monthly-marble" /> : null}
                            </span>;
                          })}
                        {designDraft === index && <span className="nail-monthly-check">✓</span>}
                      </span>
                      <span className="nail-monthly-label">{design.name}</span>
                    </button>
                  ))}
                  {monthlyCategory !== "전체" && !monthlyDesigns.some(design => design.categories.includes(monthlyCategory)) &&
                    <p className="col-span-2 py-8 text-sm text-[#6B7280]">아직 등록된 디자인이 없어요.</p>}
                </div>
              </div>
              <div className="nail-monthly-actions">
                {completed ? <>
                  <button type="button" aria-label="결과 공유하기" onClick={() => saveResult(true)} className="nail-press grid size-[52px] shrink-0 place-items-center rounded-2xl border border-[#E5E7EB] bg-[#F5F5F7]">
                    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12m-4-8 4-4 4 4M6 11H4v10h16V11h-2"/></svg>
                  </button>
                  <button type="button" onClick={() => saveResult()} className="nail-monthly-cta nail-press">
                    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5"/></svg>
                    결과 저장하기
                  </button>
                </> : <button type="button" disabled={designDraft === null || monthlyLoading} onClick={applyMonthlyDesign} className="nail-monthly-cta nail-press">
                  {monthlyLoading && <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none" />}
                  {monthlyLoading ? "적용 중…" : designDraft === null ? "디자인을 선택해 주세요" : "이 디자인 입혀보기"}
                </button>}
              </div>
              {completed && designDraft === 0 && planAiFinish(masks.length) && (
                <div className="mx-5 mt-3 flex items-center justify-between gap-2 rounded-xl border border-[#ead1da] bg-[#fff5f8] px-3 py-2">
                  <span className="text-sm font-semibold">AI로 자연스럽게 보정</span>
                  <AiFinishPlanCheck visibleNails={masks.length} />
                  {process.env.NEXT_PUBLIC_AI_FINISH_ENABLED === "1" && <AiFinishEdit key={designDraft}
                    apply={async signal => {
                      if (!photo.current) return;
                      const result = await editSyrupNails(photo.current, masks, signal);
                      if (!signal.aborted) { setCompleted(result); setOriginal(false); }
                    }} />}
                </div>
              )}
              {error && <p role="alert" className="px-5 pt-2 text-sm text-[#96364b]">{error}</p>}
            </section>
          ) : completed ? (
            <section className="nail-options-card mt-4 rounded-[22px] p-4" aria-label="완성 결과">
              <h2 className="text-lg font-bold">내 손에 입힌 네일</h2>
              <p className="mt-1 text-sm text-[#655d61]">사진 위 원본 비교로 전후를 확인해 보세요.</p>
              <div className="mt-4 grid grid-cols-[1fr_2fr] gap-2">
                <button type="button" onClick={backFromResult}
                  className="min-h-11 rounded-xl bg-[#f4e9ec] px-3 text-sm font-semibold text-[#754d59]">아트 다시 고르기</button>
                <button type="button" onClick={() => saveResult()}
                  className="nail-next-button min-h-11 rounded-xl px-3 text-sm font-bold text-white">2D 결과 저장 (PNG)</button>
              </div>
              <section className="mt-4 rounded-2xl border border-[#ead1da] bg-linear-to-br from-[#fff5f8] to-white p-4" aria-labelledby="ai-finish-title">
                <div className="flex items-center justify-between gap-2">
                  <h3 id="ai-finish-title" className="text-sm font-bold text-[#392a31]">AI로 자연스럽게 보정</h3>
                  <span className="shrink-0 rounded-full bg-[#f5e5eb] px-2 py-1 text-xs font-semibold text-[#84334e]">준비 중</span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-[#65545b]">
                  선택한 컬러와 아트는 유지하고, 손톱 끝의 경계와 광택만 자연스럽게 다듬는 기능이에요.
                </p>
              </section>
            </section>
          ) : designChoice ? (
            <section className="nail-mobile-sheet" aria-label="디자인 선택 방식">
              <h2 className="text-xl leading-tight font-bold tracking-tight">어떤 스타일로 입혀볼까요?</h2>
              <p className="mt-1 mb-4 text-[13px] text-[#6b7280]">원하는 방식을 선택해 주세요</p>
              <button type="button" onClick={() => { setChooseDesignMode(false); setMonthly(true); setArtStep(true); setOriginal(false); }}
                className="design-choice-card nail-press border-[#F0DFE3] bg-[#FCF2F2]">
                <span className="min-w-0">
                  <span className="nail-mobile-badge nail-mobile-badge--popular mb-1">인기</span>
                  <span className="block text-base font-bold">이달의 디자인</span>
                  <span className="mt-0.5 block text-[12.5px] leading-snug break-keep text-[#6b7280]">시즌 인기 아트 세트 바로 입혀보기</span>
                </span>
                <DesignFan thumbnails={([ "none", "ribbon", "french" ] as const).map(art => ({ src: artPhoto, position: `${artTile[art][0] * 50}% ${artTile[art][1] * 100}%` }))} />
                <span aria-hidden="true" className="text-xl text-[#191517]">›</span>
              </button>
              <button type="button" onClick={() => { setChooseDesignMode(false); setOriginal(false); }}
                className="design-choice-card nail-press mt-3 border-[var(--nail-border)] bg-white">
                <span className="min-w-0">
                  <span className="block text-base font-bold">직접 꾸미기</span>
                  <span className="mt-0.5 block whitespace-nowrap text-[12.5px] leading-snug text-[#6b7280]">쉐입·컬러·파츠 커스텀</span>
                </span>
                <span aria-hidden="true" className="design-choice-mini">
                  <span className="flex gap-1">
                    <svg viewBox="0 0 64 24" className="h-6 w-full rounded-md border border-[#e5e7eb] bg-[#F7F7F8]" fill="none" stroke="#4b4348" strokeWidth="1">
                      <rect x="8" y="5" width="10" height="14" rx="2" /><path d="M27 14c0-4 4-8 5-10 1 2 5 6 5 10a5 5 0 0 1-10 0Z"/><rect x="46" y="5" width="10" height="14" rx="5"/>
                    </svg>
                    <svg viewBox="0 0 24 24" className="size-6 rounded-md border border-[#e5e7eb] bg-[#F7F7F8]" fill="none" stroke="#4b4348" strokeWidth="1.2"><path d="m5 10 3-4h8l3 4-7 8zM5 10h14m-9 0 2 8 2-8-2-4z"/></svg>
                  </span>
                  <span className="mt-1 flex justify-between gap-0.5 rounded-full border border-[#e5e7eb] bg-[#F7F7F8] p-1">
                    {["#f8eee4", "#ecd0d2", "#dcb8aa", "#b98797", "#78304f", "#403536"].map(tone =>
                      <span key={tone} className="aspect-square flex-1 rounded-full ring-1 ring-black/10" style={{ backgroundColor: tone }} />)}
                  </span>
                </span>
                <span aria-hidden="true" className="text-xl text-[#191517]">›</span>
              </button>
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
              <button type="button" onClick={goBack} className="mt-4 min-h-11 w-full rounded-xl bg-[#f4e9ec] font-semibold text-[#754d59]">모양 · 컬러 수정</button>
            </section>
          ) : (
          <section className="nail-options-card mt-4 rounded-[22px] px-4 py-4" aria-label="네일 피팅 도구">
            <div className="space-y-3">
              <h2 className="text-lg font-bold tracking-tight">쉐입 · 길이 선택</h2>
              {!busy && !masks.some(mask => mask.direction) && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-[#ead1da] bg-[#fff5f8] px-3 py-2">
                  <p role="status" className="min-w-40 flex-1 text-sm leading-relaxed text-[#65545b]">
                    {masks.length
                      ? "손톱 방향을 찾지 못했어요. 컬러와 아트는 사용할 수 있지만, 모양과 길이를 바꾸려면 손톱 끝이 잘 보이는 사진이 필요해요."
                      : "손톱을 찾지 못했어요. 손톱이 잘 보이는 사진으로 다시 시도해 주세요."}
                  </p>
                  <button type="button" aria-haspopup="dialog"
                    onClick={() => photoSourceDialog.current?.showModal()}
                    className="min-h-11 rounded-lg bg-white px-3 text-sm font-semibold text-[#84334e] ring-1 ring-[#ead1da]">
                    {masks.length ? "사진 바꾸기" : "사진 다시 선택"}
                  </button>
                </div>
              )}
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
                <button type="button" disabled={busy} onClick={goBack}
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
