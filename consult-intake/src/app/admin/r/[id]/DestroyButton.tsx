"use client";

import { useFormStatus } from "react-dom";

export default function DestroyButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className="btn btn-danger btn-sm"
      disabled={pending}
      onClick={(e) => {
        if (!confirm("이 고객의 제출 정보를 지금 파기할까요? 되돌릴 수 없습니다.")) e.preventDefault();
      }}
    >
      {pending ? "파기 중…" : "지금 파기"}
    </button>
  );
}
