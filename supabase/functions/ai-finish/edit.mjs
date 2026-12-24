const MAX_BODY = 10 * 1024 * 1024;
export async function editNails(request, env) {
  const key = env("OPENAI_API_KEY");
  const allowed = env("AI_FINISH_TEST_USER_ID");
  const prompt = env("AI_FINISH_SYRUP_PROMPT");
  if (!key || !allowed || !prompt) return Response.json({error:"not_enabled"}, {status:503});
  if (!request.headers.get("content-type")?.startsWith("multipart/form-data;")) return new Response(null,{status:415});
  const reader = request.body?.getReader();
  if (!reader) return new Response(null,{status:400});
  let size = 0;
  const chunks = [];
  for (;;) {
    const {value,done} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) { void reader.cancel().catch(()=>{}); return new Response(null,{status:413}); }
    chunks.push(value);
  }
  const input = await new Response(new Blob(chunks),{headers:{"Content-Type":request.headers.get("content-type")}}).formData();
  const n = Number(input.get("visibleNails"));
  if (input.get("designId") !== "syrup-ribbon" || !Number.isInteger(n) || n < 1 || n > 5) return new Response(null,{status:400});
  const files = ["photo","reference","mask"].map(name=>input.get(name));
  for (const file of files) {
    if (!(file instanceof File) || file.type !== "image/png" || file.size < 33) return new Response(null,{status:400});
    const bytes = new Uint8Array(await file.slice(0,26).arrayBuffer());
    const header = new DataView(bytes.buffer);
    if (header.getUint32(0)!==0x89504e47 || header.getUint32(4)!==0x0d0a1a0a ||
        header.getUint32(16)!==1024 || header.getUint32(20)!==1024) return new Response(null,{status:400});
  }
  const form = new FormData();
  form.set("model","gpt-image-2.6-flare");
  form.set("size","1024x1024");
  form.set("output_format","png");
  form.set("prompt",prompt + `\n${n} visible nails; at most ${n < 3 ? 1 : 2} focal accents. Keep pixel alignment and framing.`);
  form.append("image[]",files[0],"photo.png");
  form.append("image[]",files[1],"reference.png");
  form.set("mask",files[2],"mask.png");
  const result = await fetch("https://api.openai.com/v1/images/edits",{
    method:"POST", headers:{Authorization:`Bearer ${key}`},body:form,signal:AbortSignal.timeout(90000),
  });
  if (!result.ok) return Response.json({ error:"edit_failed" },{status:result.status===429?429:502});
  const png = (await result.json()).data?.[0]?.b64_json;
  if (typeof png !== "string") return new Response(null,{status:502});
  return new Response(Uint8Array.from(atob(png),v=>v.charCodeAt(0)),{headers:{"Content-Type":"image/png"}});
}
