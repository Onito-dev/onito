export const previewOrders = [
  { id: 'ON-1042', name: 'کاسکادیا', date: '۱۲ مهر ۱۴۰۵', price: 1250000, original: 1450000, status: 'در حال آماده‌سازی', state: 'current', count: 1, art: 0, progress: 1, installment: false, paid: 1250000, tracking: '', update: '۱۳ مهر ۱۴۰۵', description: 'پرداخت تأیید شده و سفارش در حال بسته‌بندی است. پس از تحویل به شرکت ارسال، کد رهگیری اینجا نمایش داده می‌شود.' },
  { id: 'ON-1031', name: 'آزول', date: '۲ مهر ۱۴۰۵', price: 1680000, original: 1680000, status: 'تحویل شده', state: 'delivered', count: 1, art: 1, progress: 3, installment: false, paid: 1680000, tracking: 'DEMO-ON-1031', update: '۶ مهر ۱۴۰۵', description: 'مرسوله به گیرنده تحویل شده است. امیدواریم بازی، بهانهٔ دورهمی‌های خوبی باشد.' },
  { id: 'ON-1028', name: 'سایث؛ نسخهٔ کلکسیونی', date: '۲۸ شهریور ۱۴۰۵', price: 4200000, original: 4900000, status: 'در مسیر شما', state: 'current', count: 1, art: 2, progress: 2, installment: true, paid: 1400000, tracking: 'DEMO-ON-1028', update: '۱ مهر ۱۴۰۵', description: 'بسته به شرکت ارسال تحویل داده شده و در مسیر گیرنده است. کد مرسوله را در بخش ارسال ببین.' },
];
export type PreviewOrder = typeof previewOrders[number];
