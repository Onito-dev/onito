const title = 'اونیتو در حال به‌روزرسانی است';

export function maintenanceResponse(method: string, pathname: string) {
  const headers = {
    'Cache-Control': 'private, no-store',
    'Retry-After': '300',
  };
  if (pathname.startsWith('/api/')) {
    return Response.json({ success: false, message: title }, { status: 503, headers });
  }

  return new Response(method === 'HEAD' ? null : `<!doctype html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <style>
    @font-face{font-family:Vazirmatn;src:url('/fonts/vazirmatn-arabic.woff2') format('woff2');font-display:swap;font-weight:100 900}
    *{box-sizing:border-box}
    body{margin:0;min-height:100vh;min-height:100svh;display:grid;place-items:center;padding:24px;background:#f8f7fd;color:#120c2b;font-family:Vazirmatn,Tahoma,sans-serif}
    main{width:min(100%,35rem);padding:clamp(1.5rem,6vw,3rem);border:1px solid #e2daf4;border-radius:1.5rem;background:#fff;box-shadow:0 1rem 3rem #29164c12}
    img{display:block;border-radius:1rem}
    h1{margin:1.25rem 0 .5rem;font-size:clamp(1.65rem,5vw,2.35rem);line-height:1.45}
    p{margin:0;color:#4e4370;line-height:1.85}
    a{display:inline-grid;place-items:center;min-height:44px;margin-top:1.5rem;padding:.5rem 1rem;border-radius:.75rem;background:#5b21b6;color:#fff;text-decoration:none;font-weight:700}
    a:hover{background:#4c1d95}
    a:focus-visible{outline:3px solid #5b21b6;outline-offset:4px}
    @media(prefers-color-scheme:dark){
      body{background:#090614;color:#f7f5ff}
      main{background:#140e29;border-color:#392956}
      p{color:#d3cceb}
      a{background:#c4b5fd;color:#220f43}
      a:hover{background:#ddd6fe}
      a:focus-visible{outline-color:#c4b5fd}
    }
  </style>
</head>
<body>
  <main>
    <img src="/brand/onito-mark.png" width="56" height="56" alt="">
    <h1>${title}</h1>
    <p>فروشگاه به‌طور موقت در دسترس عموم نیست. لطفاً کمی بعد دوباره سر بزنید.</p>
    <a href="/maintenance-login">ورود افراد مجاز</a>
  </main>
</body>
</html>`, {
    status: 503,
    headers: {
      ...headers,
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'; frame-ancestors 'none'",
    },
  });
}
