// 네트워크 호출 없이 보정 범위와 포인트 개수를 정하는 준비 단계.
export function planAiFinish(visibleNails: number) {
  if (!Number.isInteger(visibleNails) || visibleNails < 1 || visibleNails > 5) return null;
  return {
    visibleNails,
    focalNails: visibleNails < 3 ? 1 : 2,
    preserveOutsideNailMasks: true,
  } as const;
}
