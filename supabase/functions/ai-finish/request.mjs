export function createHandler({ origins, verify, edit }) {
  return async function handle(request) {
    const origin = request.headers.get("origin");
    const headers = {
      "Cache-Control": "no-store",
      "Vary": "Origin",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "authorization, apikey, content-type",
    };
    const json = (body, status) => Response.json(body, { status, headers });
    if (origin && !origins.includes(origin)) return json({ error: "origin_not_allowed" }, 403);
    if (origin) headers["Access-Control-Allow-Origin"] = origin;
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    const token = request.headers.get("authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1];
    if (!token) return json({ error: "sign_in_required" }, 401);
    let user;
    try {
      user = await verify(token);
      if (!user) return json({ error: "sign_in_required" }, 401);
    } catch {
      return json({ error: "auth_unavailable" }, 503);
    }
    if (request.headers.get("content-type")?.startsWith("multipart/form-data;") && edit) {
      try {
        const response = await edit(request, user);
        if (response.headers.has("Content-Type")) headers["Content-Type"] = response.headers.get("Content-Type");
        return new Response(response.body, {status:response.status,headers});
      } catch {
        return json({error:"edit_failed"},502);
      }
    }
    if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
      return json({ error: "json_metadata_only" }, 415);
    }
    const reader = request.body?.getReader();
    if (!reader) return json({ error: "invalid_request" }, 400);
    const decoder = new TextDecoder();
    let raw = "", bytes = 0, payload;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 1024) {
          void reader.cancel().catch(() => {});
          return json({ error: "request_too_large" }, 413);
        }
        raw += decoder.decode(value, { stream: true });
      }
      payload = JSON.parse(raw + decoder.decode());
    } catch {
      return json({ error: "invalid_request" }, 400);
    }
    if (!payload || Object.keys(payload).length !== 2 || payload.designId !== "syrup-ribbon"
        || !Number.isInteger(payload.visibleNails) || payload.visibleNails < 1 || payload.visibleNails > 5) {
      return json({ error: "invalid_design_or_nail_count" }, 400);
    }
    return json({
      mode: "plan_only",
      designId: payload.designId,
      visibleNails: payload.visibleNails,
      focalNails: payload.visibleNails < 3 ? 1 : 2,
      preserveOutsideNailMasks: true,
    }, 200);
  };
}
