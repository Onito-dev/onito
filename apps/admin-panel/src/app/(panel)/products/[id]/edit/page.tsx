"use client";

import React from "react";
import { useParams } from "next/navigation";
import ProductForm from "@/components/ProductForm";

export default function EditProductPage() {
  // Next.js route params — /products/<id>/edit. The old pathname-splitting
  // approach grabbed the last URL segment ("edit"), which reached Prisma as
  // a product id and crashed the UUID cast.
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === "string" ? params.id : "";

  return <ProductForm productId={id} />;
}
