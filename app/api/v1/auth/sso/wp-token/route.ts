import { NextResponse } from "next/server";

export function POST() {
  return NextResponse.json({ success: false, message: "SSO آزمایشی ووکامرس حذف شده است؛ احراز هویت باید از backend اصلی انجام شود." }, { status: 410 });
}
