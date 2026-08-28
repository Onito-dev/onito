import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json({ success: false, message: "همگام‌سازی آزمایشی ووکامرس حذف شده است؛ اتصال باید از طریق backend اصلی انجام شود." }, { status: 410 });
}
