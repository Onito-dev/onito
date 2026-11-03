export const products = [
  { id: 'cascadia', title: 'کاسکادیا', english: 'CASCADIA', subtitle: 'یک تکه از طبیعت، روی میز تو', category: 'خانوادگی', price: 1250000, old: 1450000, rating: '۴٫۹', players: '۱ تا ۴ نفر', time: '۳۰ تا ۴۵ دقیقه', art: 0, tag: 'برندهٔ اشپیل دس یارس', tint: '#e9efe6' },
  { id: 'azul', title: 'آزول', english: 'AZUL', subtitle: 'زیبایی را، یک کاشی در میان بساز', category: 'خانوادگی', price: 1680000, old: 0, rating: '۴٫۸', players: '۲ تا ۴ نفر', time: '۳۰ تا ۴۵ دقیقه', art: 1, tag: 'پیشنهاد برای شروع', tint: '#e8edf5' },
  { id: 'scythe', title: 'سایث؛ نسخهٔ کلکسیونی', english: 'SCYTHE', subtitle: 'هر تصمیم، دنیای تو را عوض می‌کند', category: 'استراتژیک', price: 4200000, old: 4900000, rating: '۵٫۰', players: '۱ تا ۵ نفر', time: '۹۰ تا ۱۴۰ دقیقه', art: 2, tag: '', tint: '#f0ebdf' },
  { id: 'blood-rage', title: 'بلاد ریج؛ نسخهٔ دیلاکس', english: 'BLOOD RAGE', subtitle: 'حماسه‌ای برای آخرین نبرد', category: 'استراتژیک', price: 3850000, old: 4600000, rating: '۴٫۹', players: '۲ تا ۴ نفر', time: '۶۰ تا ۹۰ دقیقه', art: 3, tag: '', tint: '#f0e6e8' },
];
export type Product = typeof products[number];
