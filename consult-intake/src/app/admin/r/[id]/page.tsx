import { redirect } from "next/navigation";

// 알림 메일의 링크(/admin/r/{id})는 목록 + 상세 서랍 화면으로 연결한다.
export default async function RequestDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/admin?view=${encodeURIComponent(id)}`);
}
