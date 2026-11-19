export function maintenanceResponse(method: string, pathname: string, notice?: { reason: string }) {
  const title = notice ? 'اونیتو در حال به‌روزرسانی است' : 'فروشگاه اونیتو موقتاً در دسترس نیست';
  const headers = {
    'Cache-Control': 'private, no-store',
    'Retry-After': notice ? '300' : '30',
    'X-Onito-Storefront-Status': notice ? 'maintenance' : 'backend-unavailable',
  };
  if (pathname.startsWith('/api/')) {
    return Response.json({ success: false, message: title }, { status: 503, headers });
  }

  // The admin writes plain text. Escape it before inserting it into HTML.
  const publicReason = notice?.reason.trim().replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

  return new Response(method === 'HEAD' ? null : `<!doctype html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <style>
    @font-face {
      font-family: Vazirmatn;
      src: url('/fonts/vazirmatn-arabic.woff2') format('woff2');
      font-display: swap;
      font-weight: 100 900;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      min-height: 100svh;
      display: grid;
      place-items: center;
      padding: clamp(14px, 4vw, 48px);
      background: radial-gradient(ellipse at 16% 9%, #382362 0%, transparent 49%), #100a1d;
      color: #f9f5ff;
      font-family: Vazirmatn, Tahoma, sans-serif;
    }
    main {
      display: grid;
      grid-template-columns: minmax(0, 1.08fr) minmax(0, 1fr);
      width: min(100%, 65rem);
      overflow: hidden;
      border: 1px solid #4b3768;
      border-radius: clamp(20px, 3vw, 34px);
      background: #1b112b;
      box-shadow: 0 28px 80px #08041094;
      animation: arrive 600ms ease-out both;
    }
    .content { align-self: center; padding: clamp(24px, 5vw, 60px); }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      color: #e4d6ff;
      font-size: 1.05rem;
      font-weight: 800;
    }
    .brand img { display: block; border-radius: 12px; }
    h1 {
      margin: 1.55rem 0 .8rem;
      font-size: clamp(1.78rem, 4.25vw, 3.2rem);
      font-weight: 900;
      line-height: 1.4;
      text-wrap: balance;
    }
    .intro { margin: 0; color: #d9cde9; line-height: 1.85; }
    .reason {
      margin-block-start: 1.25rem;
      padding: 13px 16px;
      border: 1px solid #523c71;
      border-inline-start: 3px solid #c4a5ff;
      border-radius: 12px;
      background: #261838;
    }
    .reason h2 { margin: 0; color: #dbc5ff; font-size: .9rem; }
    .reason p { margin: .35rem 0 0; line-height: 1.85; white-space: pre-wrap; overflow-wrap: anywhere; }
    a {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 12px;
      min-height: 46px;
      margin-top: 1.5rem;
      padding: .55rem 1rem;
      border-radius: 12px;
      background: #e1d0ff;
      color: #281443;
      text-decoration: none;
      font-weight: 800;
      transition: background-color 150ms ease;
    }
    a:hover { background: #efe5ff; }
    a:focus-visible { outline: 3px solid #e1d0ff; outline-offset: 4px; }
    .scene {
      position: relative;
      isolation: isolate;
      overflow: hidden;
      min-height: 390px;
      background:
        radial-gradient(ellipse at 43% 33%, #a77af678 0%, transparent 52%),
        radial-gradient(ellipse at 85% 98%, #fa967451 0%, transparent 45%),
        linear-gradient(145deg, #2d194b 8%, #58378b);
    }
    .board {
      position: absolute;
      inset: 44% -30% -62%;
      transform: perspective(280px) rotateX(38deg) rotateZ(-18deg);
      border: 10px solid #c0a0f132;
      border-radius: 28px;
      background: repeating-conic-gradient(#2f1b52 0% 25%, #593780 0% 50%) 0 0 / 74px 74px;
      box-shadow: 0 22px 45px #160c2d88;
      opacity: .72;
    }
    .shadow {
      position: absolute;
      inset: 58% 13% 7%;
      background: radial-gradient(ellipse, #170b2cbd 0%, transparent 66%);
    }
    .piece { position: absolute; width: var(--size); height: var(--size); perspective: 650px; }
    .large {
      --size: clamp(74px, 10vw, 126px);
      --front: #d5bbfa; --top: #ebd9ff; --side: #9570cb; --pip: #442665;
      top: 29%; left: 32%;
      animation: float 1600ms ease-in-out 2;
    }
    .small {
      --size: clamp(43px, 6vw, 76px);
      --front: #ffc3a9; --top: #ffe0cc; --side: #d57868; --pip: #683030;
      top: 60%; left: 68%;
      animation: float 1600ms 320ms ease-in-out 2;
    }
    .die {
      position: relative;
      width: 100%;
      height: 100%;
      transform-style: preserve-3d;
      transform: rotateX(-25deg) rotateY(-32deg) rotateZ(-11deg);
    }
    .small .die { transform: rotateX(-20deg) rotateY(-38deg) rotateZ(12deg); }
    .face {
      position: absolute;
      inset: 0;
      border-radius: 15%;
      box-shadow: inset 0 0 0 1px #fff5;
      backface-visibility: hidden;
    }
    .front {
      transform: translateZ(calc(var(--size) / 2));
      background:
        radial-gradient(circle at 30% 30%, var(--pip) 0 7%, transparent 8%),
        radial-gradient(circle at 50% 50%, var(--pip) 0 7%, transparent 8%),
        radial-gradient(circle at 70% 70%, var(--pip) 0 7%, transparent 8%), var(--front);
    }
    .top {
      transform: rotateX(90deg) translateZ(calc(var(--size) / 2));
      background: radial-gradient(circle, var(--pip) 0 9%, transparent 10%), var(--top);
    }
    .side {
      transform: rotateY(90deg) translateZ(calc(var(--size) / 2));
      background:
        radial-gradient(circle at 32% 32%, var(--pip) 0 7%, transparent 8%),
        radial-gradient(circle at 68% 68%, var(--pip) 0 7%, transparent 8%), var(--side);
    }
    @keyframes arrive { from { opacity: 0; transform: translateY(12px); } }
    @keyframes float { 50% { transform: translateY(-14px) rotate(5deg); } }
    @media (max-width: 680px) {
      main { grid-template-columns: minmax(0, 1fr); }
      .scene { grid-row: 1; min-height: clamp(150px, 43vw, 245px); }
      .large { top: 22%; left: 38%; }
      .small { top: 52%; left: 65%; }
      h1 { margin-top: 1.1rem; }
    }
    @media (prefers-reduced-motion: reduce) {
      main, .piece { animation: none; }
      a { transition: none; }
    }
  </style>
</head>
<body>
  <main>
    <div class="content">
      <div class="brand"><img src="/brand/onito-mark.png" width="40" height="40" alt=""> اونیتو</div>
      <h1>${title}</h1>
      <p class="intro">لطفاً کمی بعد دوباره به فروشگاه سر بزنید.</p>
      ${publicReason ? `<section class="reason"><h2>دلیل به‌روزرسانی</h2><p dir="auto">${publicReason}</p></section>` : ''}
      ${notice ? '<a href="/maintenance-login">ورود افراد مجاز <span aria-hidden="true">←</span></a>' : ''}
    </div>
    <div class="scene" aria-hidden="true">
      <div class="board"></div>
      <div class="shadow"></div>
      <div class="piece large"><div class="die"><span class="face front"></span><span class="face top"></span><span class="face side"></span></div></div>
      <div class="piece small"><div class="die"><span class="face front"></span><span class="face top"></span><span class="face side"></span></div></div>
    </div>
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
