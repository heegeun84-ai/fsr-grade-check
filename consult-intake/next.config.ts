import type { NextConfig } from "next";

const securityHeaders = [
  // 링크 토큰이 URL 경로에 있으므로 외부로 Referer가 새지 않게 막는다.
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

const noStore = [{ key: "Cache-Control", value: "no-store, max-age=0" }];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // 모듈 스키마·동의 문구 파일을 서버 번들에 포함한다(코드 수정 없이 파일만 추가하면 반영).
  outputFileTracingIncludes: { "/**": ["./modules/**/*", "./config/**/*"] },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/f/:path*", headers: noStore },
      { source: "/admin/:path*", headers: noStore },
      { source: "/api/:path*", headers: noStore },
    ];
  },
};

export default nextConfig;
