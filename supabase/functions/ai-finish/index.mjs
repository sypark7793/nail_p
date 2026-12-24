import { createHandler } from "./request.mjs";
import { editNails } from "./edit.mjs";

// 테스트 계정 한 개만 허용하고, 같은 인스턴스의 중복 실행을 차단한다.
let active = false;
let lastAttempt = 0;

Deno.serve(createHandler({
  origins: (Deno.env.get("AI_FINISH_ORIGINS") ?? "").split(",").map(value => value.trim()).filter(Boolean),
  async verify(token) {
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_ANON_KEY");
    if (!url || !key) throw new Error("Auth configuration missing");
    const response = await fetch(new URL("/auth/v1/user", url), {
      headers: { apikey: key, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });
    return response.ok ? await response.json() : null;
  },
  async edit(request, user) {
    const allowed = Deno.env.get("AI_FINISH_TEST_USER_ID");
    if (!allowed || user.id !== allowed) return new Response(null,{status:403});
    if (active || Date.now() - lastAttempt < 60000) return new Response(null,{status:429});
    active = true;
    lastAttempt = Date.now();
    try { return await editNails(request, name => Deno.env.get(name)); }
    finally { active = false; }
  },
}));
