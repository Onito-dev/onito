"use client";

import React from "react";
import { useParams } from "next/navigation";
import CampaignForm from "@/components/CampaignForm";

export default function EditCampaignPage() {
  // Route params, not pathname splitting: the last URL segment is "edit",
  // which would reach Prisma as a campaign id and crash the UUID cast.
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === "string" ? params.id : "";

  return <CampaignForm campaignId={id} />;
}
