import { linkDefaultDays } from "@/lib/env";
import { selectableModules } from "@/lib/service";
import NewRequestForm from "./NewRequestForm";

export const dynamic = "force-dynamic";

export default function NewRequestPage() {
  return <NewRequestForm modules={selectableModules()} defaultDays={linkDefaultDays()} />;
}
