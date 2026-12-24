import { planAiFinish } from "../ai-finish-plan";
import { createSupabaseClient } from "./client";
import type { NailMask } from "../fitting";

export async function editSyrupNails(source: ImageData, masks: NailMask[], signal: AbortSignal) {
  const client = createSupabaseClient();
  const {data:{session}} = await client.auth.getSession();
  if (!session) throw new Error("테스트 계정으로 로그인해 주세요.");
  const make = (w:number,h:number) => {
    const canvas = document.createElement("canvas");
    canvas.width=w; canvas.height=h;
    return canvas.getContext("2d")!;
  };
  const photo = make(source.width,source.height);
  photo.putImageData(source,0,0);
  const alpha = new Uint8Array(source.width*source.height);
  for (const mask of masks) for (let i=0;i<mask.alpha.length;i++) {
    const x=mask.x+i%mask.width,y=mask.y+Math.floor(i/mask.width);
    if (x>=0&&x<source.width&&y>=0&&y<source.height) {
      const j=y*source.width+x;
      alpha[j]=Math.max(alpha[j],mask.alpha[i]);
    }
  }
  const m=make(source.width,source.height), pixels=m.createImageData(source.width,source.height);
  for(let i=0;i<alpha.length;i++) pixels.data[4*i+3]=alpha[i] >= 128 ? 0 : 255;
  m.putImageData(pixels,0,0);
  const scale=1024/Math.max(source.width,source.height);
  const w=Math.round(source.width*scale),h=Math.round(source.height*scale),x=Math.floor((1024-w)/2),y=Math.floor((1024-h)/2);
  const square=make(1024,1024), squareMask=make(1024,1024), ref=make(1024,1024);
  square.fillStyle="#fff"; square.fillRect(0,0,1024,1024); square.drawImage(photo.canvas,x,y,w,h);
  squareMask.fillRect(0,0,1024,1024);
  squareMask.clearRect(x,y,w,h); squareMask.imageSmoothingEnabled=false; squareMask.drawImage(m.canvas,x,y,w,h);
  const refImage=new Image();
  refImage.src=(process.env.NEXT_PUBLIC_BASE_PATH ?? "")+"/examples/monthly-syrup-ribbon.png";
  await refImage.decode(); ref.drawImage(refImage,0,0,1024,1024);
  const png=(canvas:HTMLCanvasElement)=>new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("PNG를 만들 수 없어요.")),"image/png"));
  const form=new FormData();
  form.set("designId","syrup-ribbon"); form.set("visibleNails",String(masks.length));
  for(const [name,ctx] of [["photo",square],["reference",ref],["mask",squareMask]] as const) form.set(name,await png(ctx.canvas),name+".png");
  const response=await fetch(new URL("/functions/v1/ai-finish",process.env.NEXT_PUBLIC_SUPABASE_URL),{
    method:"POST",headers:{Authorization:`Bearer ${session.access_token}`,apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!},body:form,signal,
  });
  if (!response.ok || !response.headers.get("content-type")?.startsWith("image/png")) {
    throw new Error(response.status===429?"잠시 후 다시 시도해 주세요.":"AI 보정을 사용할 수 없어요. 2D 결과는 저장할 수 있어요.");
  }
  const bitmap=await createImageBitmap(await response.blob());
  try {
    if(bitmap.width!==1024||bitmap.height!==1024) throw new Error("보정 사진의 크기가 맞지 않아요.");
    const output=make(source.width,source.height);
    output.drawImage(bitmap,x,y,w,h,0,0,source.width,source.height);
    const edited=output.getImageData(0,0,source.width,source.height);
    const merged=new ImageData(new Uint8ClampedArray(source.data),source.width,source.height);
    for(let i=0;i<alpha.length;i++){
      const a=alpha[i]/255;
      for(let c=0;c<3&&a>0;c++) merged.data[4*i+c]=source.data[4*i+c]*(1-a)+edited.data[4*i+c]*a;
    }
    return merged;
  } finally { bitmap.close(); }
}

export async function requestAiFinishPlan(visibleNails: number, signal: AbortSignal) {
  const expected = planAiFinish(visibleNails);
  if (!expected) throw new Error("손톱이 1~5개 인식된 사진이 필요해요.");
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    throw new Error("Supabase 테스트 환경이 아직 연결되지 않았어요.");
  }
  const client = createSupabaseClient();
  const { data: { session }, error } = await client.auth.getSession();
  if (error || !session) throw new Error("보정 계획을 확인하려면 테스트 계정 로그인이 필요해요.");
  const response = await fetch(new URL("/functions/v1/ai-finish", process.env.NEXT_PUBLIC_SUPABASE_URL), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ designId: "syrup-ribbon", visibleNails }),
    signal,
  });
  if (response.status === 401) throw new Error("로그인 세션이 만료됐어요. 다시 로그인해 주세요.");
  if (!response.ok) throw new Error("보정 계획을 받지 못했어요. 테스트 함수 연결을 확인해 주세요.");
  const plan = await response.json();
  if (plan?.mode !== "plan_only" || plan.designId !== "syrup-ribbon" || plan.visibleNails !== visibleNails
      || plan.focalNails !== expected.focalNails || plan.preserveOutsideNailMasks !== true) {
    throw new Error("보정 계획 응답을 확인할 수 없어요.");
  }
  return expected;
}
