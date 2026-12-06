"use client";

import PostalLabelsWorkspace from "../../../../packages/panel-postal-labels/PostalLabelsWorkspace";
import { ErrorBox } from "@/components/ui";
import { useAuth } from "@/context/AuthContext";
import { ORDER_STATUS, PAYMENT_STATUS, statusMeta } from "@/lib/format";

export default function PublisherPostalLabelsWorkspace({ productId }: { productId: string }) {
  const { api, me } = useAuth();
  if (!me?.publisherId || !me.roles.includes("publisher") || !me.permissions.includes("reports.read")) {
    return <ErrorBox message="برای ساخت برچسب پستی باید به گزارش فروش ناشر دسترسی داشته باشید." />;
  }

  return <PostalLabelsWorkspace
    key={me.user.id}
    api={api}
    productId={productId}
    viewerId={me.user.id}
    canUpdate={me.permissions.includes("orders.update")}
    publisherView
    orderLabel={status => statusMeta(ORDER_STATUS, status).label}
    paymentLabel={status => statusMeta(PAYMENT_STATUS, status).label}
  />;
}
