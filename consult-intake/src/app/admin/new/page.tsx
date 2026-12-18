import { redirect } from "next/navigation";

export default function NewRequestPage() {
  redirect("/admin?new=1");
}
