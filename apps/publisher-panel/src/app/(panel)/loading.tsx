import { PageLoading } from "@/components/ui";

/**
 * Next.js renders this inside `(panel)/layout.tsx` while a child route is
 * loading, so the sidebar and its pending indicator stay interactive and the
 * content area swaps straight to a skeleton instead of the old page.
 */
export default function PanelLoading() {
  return <PageLoading />;
}
