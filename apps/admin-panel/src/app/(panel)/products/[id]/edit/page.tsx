"use client";

import React, { useEffect, useState } from "react";
import ProductForm from "@/components/ProductForm";
import { Spinner } from "@/components/ui";

export default function EditProductPage() {
  const [id, setId] = useState<string>("");

  useEffect(() => {
    const parts = window.location.pathname.split("/");
    setId(parts[parts.length - 1]);
  }, []);

  if (!id) {
    return (
      <div className="flex justify-center py-24">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  return <ProductForm productId={id} />;
}
