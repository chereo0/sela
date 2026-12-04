import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser } from "@/server/auth";
import { AdminDashboard } from "./AdminDashboard";

export const metadata: Metadata = { title: "Sela — Admin" };

export default async function AdminPage() {
  const user = await currentUser();
  // signed out, or an admin who hasn't entered the emailed code for this session
  if (!user || user.needsAdminCode) redirect("/login?next=/admin");
  if (user.role !== "ADMIN") redirect("/");
  return <AdminDashboard />;
}
