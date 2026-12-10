"use client";
import { AdminDashboard, DeveloperDashboard, ManagerDashboard } from "@/components/dashboards";
import { useAuth } from "@/context/AuthContext";

export default function DashboardPage() {
  const { user } = useAuth();
  if (user.role === "admin") return <AdminDashboard user={user} />;
  if (user.role === "project_manager") return <ManagerDashboard user={user} />;
  return <DeveloperDashboard user={user} />;
}
