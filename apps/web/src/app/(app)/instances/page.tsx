import { redirect } from "next/navigation";

export default function InstancesRedirectPage() {
  redirect("/settings?tab=whatsapp");
}
