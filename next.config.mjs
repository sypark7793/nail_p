const basePath = process.env.PAGES_BASE_PATH ?? "";
export default {
  basePath,
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  ...(process.env.PAGES_EXPORT === "1" ? { output: "export", trailingSlash: true } : {}),
};
