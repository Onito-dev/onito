import { NextResponse } from 'next/server';
import { backendFetch, authHeader } from '@/src/lib/backend-proxy';

export const dynamic = 'force-dynamic';

/**
 * POST /api/uploads/receipts — card-to-card receipt images.
 *
 * The browser sends the image ITSELF as the body with its own `Content-Type`
 * (`image/jpeg`, …), mirroring the backend's raw-bytes upload contract, so
 * there is no multipart parsing on either side. The backend sniffs the bytes
 * and stores the file under `UPLOAD_DIR`, returning the public URL that the
 * caller then saves on the order or the installment.
 *
 * Keeping the bytes out of the JSON body is the whole point: a receipt used to
 * travel as a base64 data URL, which bloated every row and every API response
 * that mentioned it.
 */
export async function POST(request: Request) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) {
    return NextResponse.json(
      { success: false, message: 'برای بارگذاری رسید ابتدا وارد حساب کاربری خود شوید.' },
      { status: 401 },
    );
  }

  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.startsWith('image/')) {
    return NextResponse.json(
      { success: false, message: 'فقط فایل تصویری (JPG، PNG یا WebP) قابل بارگذاری است.' },
      { status: 400 },
    );
  }

  const bytes = Buffer.from(await request.arrayBuffer());
  if (!bytes.length) {
    return NextResponse.json(
      { success: false, message: 'فایلی ارسال نشده است.' },
      { status: 400 },
    );
  }

  try {
    const fileName = request.headers.get('x-file-name');
    const result = await backendFetch('/api/v1/uploads/receipts', {
      method: 'POST',
      headers: {
        ...authHeader(token),
        'Content-Type': contentType,
        // Optional hint only — the backend decides the real format by sniffing.
        ...(fileName ? { 'X-File-Name': fileName } : {}),
      },
      body: bytes,
    });
    return NextResponse.json(result, { status: 201 });
  } catch (err: unknown) {
    const status = (err as { status?: number }).status ?? 500;
    const message =
      (err as { message?: string }).message || 'بارگذاری تصویر رسید ناموفق بود.';
    return NextResponse.json({ success: false, message }, { status });
  }
}
