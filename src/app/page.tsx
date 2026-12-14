import { redirect } from "next/navigation";
import { blockedReason, currentUser, homeFor } from "@/lib/auth";

export default async function Home() {
  const user = await currentUser();
  if (!user) redirect("/login");
  redirect(blockedReason(user) ? "/blocked" : homeFor(user.role));
}
