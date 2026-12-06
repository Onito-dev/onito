"use client";

import PostalLabelsWorkspace from "../../../../packages/panel-postal-labels/PostalLabelsWorkspace";
import { useAuth } from "@/context/AuthContext";
import { ORDER_STATUS, PAYMENT_STATUS, statusMeta } from "@/lib/format";

export default function AdminPostalLabelsWorkspace({ productId }: { productId: string }) {
  const { api, me } = useAuth();
  const canUpdate = Boolean(me?.permissions.includes("orders.update") ||
    me?.roles.some(role => role === "admin" || role === "super_admin"));

  return <PostalLabelsWorkspace
    api={api}
    productId={productId}
    viewerId={me?.user.id}
    canUpdate={canUpdate}
    orderLabel={status => statusMeta(ORDER_STATUS, status).label}
    paymentLabel={status => statusMeta(PAYMENT_STATUS, status).label}
  />;
}
