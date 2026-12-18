import "server-only";
import type { NextAuthOptions } from "next-auth";
import { getServerSession } from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import { redirect } from "next/navigation";
import { adminEmail, devBypass } from "./env";

export const authOptions: NextAuthOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    }),
  ],
  session: { strategy: "jwt", maxAge: 8 * 60 * 60 },
  callbacks: {
    // 설계사 본인 구글 계정(ADMIN_EMAIL)만 로그인 허용
    async signIn({ profile }) {
      const p = profile as { email?: string; email_verified?: boolean } | undefined;
      const allowed = adminEmail();
      return !!allowed && !!p?.email && p.email_verified === true && p.email.toLowerCase() === allowed;
    },
  },
};

/** 관리자 세션 확인. 실패 시 로그인 화면으로 보낸다. 반환값은 로그용 행위자 표기. */
export async function requireAdmin(): Promise<string> {
  const who = await currentAdmin();
  if (!who) redirect("/api/auth/signin?callbackUrl=%2Fadmin");
  return who;
}

export async function currentAdmin(): Promise<string | null> {
  if (devBypass()) return "dev-admin";
  const session = await getServerSession(authOptions);
  const email = session?.user?.email?.toLowerCase();
  if (!email || email !== adminEmail()) return null;
  return "admin";
}
