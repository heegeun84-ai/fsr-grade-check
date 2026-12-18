"use server";

import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { appUrl, planner, retentionDays } from "@/lib/env";
import { inviteMessage } from "@/lib/message";
import { createRequest, destroyRequest } from "@/lib/service";

export interface CreateState {
  error?: string;
  link?: string;
  message?: string;
  expiresAt?: string;
  modules?: string[];
}

export async function createAction(_prev: CreateState, form: FormData): Promise<CreateState> {
  const actor = await requireAdmin();
  try {
    const r = await createRequest(
      {
        alias: String(form.get("alias") ?? ""),
        modules: form.getAll("modules").map(String),
        validDays: Number(form.get("validDays") ?? 7),
      },
      actor,
    );
    const link = `${appUrl()}/f/${r.token}`;
    const p = planner();
    return {
      link,
      expiresAt: r.expiresAt,
      modules: r.modules.map((m) => m.title),
      message: inviteMessage({ link, expiresAt: r.expiresAt, plannerName: p.name, plannerTitle: p.title, plannerPhone: p.phone, retentionDays: retentionDays() }),
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "요청을 만들지 못했습니다." };
  }
}

export async function destroyAction(form: FormData) {
  const actor = await requireAdmin();
  const id = String(form.get("id") ?? "");
  await destroyRequest(id, actor, "관리자 수동 파기");
  redirect("/admin?destroyed=1");
}
