/** 카카오톡·문자로 보낼 안내 문구(존댓말, 따뜻한 톤). 고객 개인정보·별칭은 넣지 않는다. */
export function inviteMessage(opts: { link: string; expiresAt: string; plannerName: string; plannerTitle: string; plannerPhone: string; retentionDays: number }): string {
  const until = new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "short", timeZone: "Asia/Seoul" }).format(new Date(opts.expiresAt));
  return [
    `안녕하세요, 고객님. ${opts.plannerTitle} ${opts.plannerName}입니다.`,
    "",
    "상담을 더 꼼꼼하게 준비하고 싶어서 몇 가지 정보를 여쭙고자 합니다.",
    "아래 링크에서 3~5분 정도면 편하게 입력하실 수 있어요.",
    "",
    `▶ ${opts.link}`,
    `(${until}까지 사용 가능 · 한 번만 제출할 수 있어요)`,
    "",
    `입력하신 정보는 상담 준비에만 사용하고, 저만 열람하며, 제출일로부터 ${opts.retentionDays}일 뒤 자동으로 파기됩니다.`,
    "궁금하신 점은 언제든 편하게 연락 주세요. 감사합니다.",
    "",
    `${opts.plannerName} 드림${opts.plannerPhone ? ` (${opts.plannerPhone})` : ""}`,
  ].join("\n");
}
