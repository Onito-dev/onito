"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import Sidebar from "@/components/Sidebar";
import { FullScreenSpinner } from "@/components/ui";

export default function PanelLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { ready, isAuthenticated } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (ready && !isAuthenticated) router.replace("/login");
  }, [ready, isAuthenticated, router]);

  if (!ready) return <FullScreenSpinner />;
  if (!isAuthenticated) return null;

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      {/* pt-14: clear the fixed mobile top bar (hidden on lg) */}
      <main className="min-w-0 flex-1 px-4 pb-10 pt-16 sm:px-6 lg:p-8 lg:pt-8">
        {children}
      </main>
    </div>
  );
}
