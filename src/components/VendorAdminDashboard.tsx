import React, { useState, useEffect } from 'react';
import {
  ShieldCheck, Check, X, Receipt, Eye, Building2, Flame, Layers,
  AlertCircle, CheckCircle2, Users, CreditCard, Wallet, Clock
} from 'lucide-react';
import { Order, KickstarterCampaign, Vendor, WalletTransaction, User } from '../types';
import { formatToman, formatNumberFa } from '../lib/utils';

interface PendingInstallmentItem {
  orderId: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  stageNumber: number;
  stageName: string;
  amountToman: number;
  dueDateFa: string;
  trackingCode?: string;
  receiptImageUrl?: string;
  campaignTitle: string;
}

interface VendorAdminDashboardProps {
  orders: Order[];
  campaigns: KickstarterCampaign[];
  vendors: Vendor[];
  user?: User;
  onApproveReceipt: (orderId: string) => void;
  onRejectReceipt: (orderId: string, reason: string) => void;
  onApproveInstallmentReceipt?: (orderId: string, stageNumber: number) => void;
  onRejectInstallmentReceipt?: (orderId: string, stageNumber: number, reason: string) => void;
}

export const VendorAdminDashboard: React.FC<VendorAdminDashboardProps> = ({
  orders,
  campaigns,
  vendors,
  user,
  onApproveReceipt,
  onRejectReceipt,
  onApproveInstallmentReceipt,
  onRejectInstallmentReceipt,
}) => {
  const [selectedReceiptOrder, setSelectedReceiptOrder] = useState<Order | null>(null);
  const [selectedInstallment, setSelectedInstallment] = useState<PendingInstallmentItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [activeTab, setActiveTab] = useState<'receipts' | 'campaigns'>('receipts');
  const [receiptSubFilter, setReceiptSubFilter] = useState<'all' | 'orders' | 'installments'>('all');

  // 1. Direct order receipts
  const pendingReceiptOrders = orders.filter(o => o.paymentStatus === 'receipt_uploaded' || o.paymentStatus === 'under_review');

  // 2. Installment stage receipts
  const pendingInstallments: PendingInstallmentItem[] = [];
  orders.forEach(order => {
    const rawStages = order.installmentStages || (order.installmentSchedule ? order.installmentSchedule.map(s => ({
      stageNumber: s.installmentNumber,
      stageName: s.title,
      amountToman: s.amountToman,
      dueDateDescription: s.dueDateFa,
      status: s.status,
      paidDate: s.paidDate,
      trackingCode: s.trackingCode,
      receiptImageUrl: s.receiptImageUrl
    })) : []);

    rawStages.forEach(stage => {
      if (stage.status === 'under_review' || stage.status === 'pending_review') {
        pendingInstallments.push({
          orderId: order.id,
          orderNumber: order.orderNumber,
          customerName: order.user?.name || order.user?.displayName || 'خریدار',
          customerPhone: order.user?.phone || '۰۹۱۲۳۴۵۶۷۸۹',
          stageNumber: stage.stageNumber,
          stageName: stage.stageName,
          amountToman: stage.amountToman,
          dueDateFa: stage.dueDateDescription,
          trackingCode: stage.trackingCode,
          receiptImageUrl: stage.receiptImageUrl,
          campaignTitle: order.items[0]?.gameTitleFa || order.items[0]?.titleFa || 'سفارش بردگیم'
        });
      }
    });
  });

  const totalPendingCount = pendingReceiptOrders.length + pendingInstallments.length;

  const handleApproveOrderReceipt = (orderId: string) => {
    onApproveReceipt(orderId);
    setSelectedReceiptOrder(null);
  };

  const handleRejectOrderReceipt = (orderId: string) => {
    onRejectReceipt(orderId, rejectReason || 'اطلاعات فیش واریزی با گردش حساب همخوانی ندارد.');
    setSelectedReceiptOrder(null);
    setRejectReason('');
  };

  const handleApproveInstallment = (orderId: string, stageNumber: number) => {
    if (onApproveInstallmentReceipt) {
      onApproveInstallmentReceipt(orderId, stageNumber);
    }
    setSelectedInstallment(null);
  };

  const handleRejectInstallment = (orderId: string, stageNumber: number) => {
    if (onRejectInstallmentReceipt) {
      onRejectInstallmentReceipt(orderId, stageNumber, rejectReason || 'اطلاعات فیش بانکی قسط مورد تایید نیست.');
    }
    setSelectedInstallment(null);
    setRejectReason('');
  };


  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 animate-in fade-in">

      {/* Dashboard Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-bold text-emerald-400 bg-emerald-500/10 px-3 py-1 rounded-lg border border-emerald-500/20 mb-2">
            <ShieldCheck className="w-4 h-4" />
            <span>پنل مدیریت مرکزی Onito و تایید مالی ناشران</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-white">میز کار ادمین و تایید واریزهای بانکی</h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            بررسی و تایید فیش‌های کارت‌به‌کارت سفارشات، اقساط سررسید شده و شارژ کیف پول.
          </p>
        </div>

        {/* Quick Tabs */}
        <div className="flex items-center gap-2 bg-slate-900 p-1.5 rounded-2xl border border-slate-800 overflow-x-auto max-w-full">
          <button
            onClick={() => setActiveTab('receipts')}
            className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
              activeTab === 'receipts' ? 'bg-green-500 text-slate-950 shadow-md font-black' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Receipt className="w-4 h-4" />
            <span>صف تایید فیش‌ها ({totalPendingCount})</span>
          </button>

          <button
            onClick={() => setActiveTab('campaigns')}
            className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
              activeTab === 'campaigns' ? 'bg-green-500 text-slate-950 shadow-md font-black' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Flame className="w-4 h-4" />
            <span>مدیریت کیک‌استارتر</span>
          </button>

        </div>
      </div>

      {/* 3 Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-slate-900 p-5 rounded-3xl border border-slate-800 space-y-1">
          <span className="text-xs text-slate-400">مجموع فیش‌های در انتظار بررسی:</span>
          <div className="text-2xl font-black text-green-400">
            {formatNumberFa(totalPendingCount)} فیش
          </div>
          <p className="text-[11px] text-slate-500">
            {pendingReceiptOrders.length} سفارش • {pendingInstallments.length} قسط
          </p>
        </div>

        <div className="bg-slate-900 p-5 rounded-3xl border border-slate-800 space-y-1">
          <span className="text-xs text-slate-400">مجموع سرمایه جذب‌شده کیک‌استارتر:</span>
          <div className="text-2xl font-black text-emerald-400">
            {formatToman(campaigns.reduce((s, c) => s + c.raisedToman, 0))}
          </div>
          <p className="text-[11px] text-slate-500">از مجموع ۲ کمپین فعال</p>
        </div>

        <div className="bg-slate-900 p-5 rounded-3xl border border-slate-800 space-y-1">
          <span className="text-xs text-slate-400">فروشندگان و ناشران تاییدشده:</span>
          <div className="text-2xl font-black text-white">
            {formatNumberFa(vendors.length)} استودیو
          </div>
          <p className="text-[11px] text-slate-500">دارای شماره کارت و حساب بانکی فعال</p>
        </div>
      </div>

      {/* Tab 1: Receipts Queue */}
      {activeTab === 'receipts' && (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-6 animate-in fade-in">

          {/* Subfilter Pills */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                onClick={() => setReceiptSubFilter('all')}
                className={`px-3.5 py-1.5 rounded-xl font-bold transition-all ${
                  receiptSubFilter === 'all'
                    ? 'bg-green-500 text-slate-950 shadow-sm'
                    : 'bg-slate-800 text-slate-300 hover:text-white'
                }`}
              >
                همه فیش‌ها ({totalPendingCount})
              </button>

              <button
                onClick={() => setReceiptSubFilter('orders')}
                className={`px-3.5 py-1.5 rounded-xl font-bold transition-all flex items-center gap-1.5 ${
                  receiptSubFilter === 'orders'
                    ? 'bg-green-500 text-slate-950 shadow-sm'
                    : 'bg-slate-800 text-slate-300 hover:text-white'
                }`}
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>فیش سفارشات ({pendingReceiptOrders.length})</span>
              </button>

              <button
                onClick={() => setReceiptSubFilter('installments')}
                className={`px-3.5 py-1.5 rounded-xl font-bold transition-all flex items-center gap-1.5 ${
                  receiptSubFilter === 'installments'
                    ? 'bg-green-500 text-slate-950 shadow-sm'
                    : 'bg-slate-800 text-slate-300 hover:text-white'
                }`}
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>فیش اقساط ({pendingInstallments.length})</span>
              </button>

  
            </div>

            <span className="text-xs text-slate-400">
              کلیک روی «بررسی فیش» جهت مشاهده رسید و تصمیم‌گیری
            </span>
          </div>

          {totalPendingCount === 0 ? (
            <div className="p-8 text-center bg-slate-950 rounded-2xl border border-slate-800 space-y-2">
              <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
              <h3 className="text-sm font-bold text-white">همه فیش‌های بانکی بررسی و تایید شده‌اند</h3>
              <p className="text-xs text-slate-400">فیش جدیدی در صف انتظار تایید مالی نیست.</p>
            </div>
          ) : (
            <div className="space-y-6">

              {/* 1. DIRECT ORDER RECEIPTS */}
              {(receiptSubFilter === 'all' || receiptSubFilter === 'orders') && pendingReceiptOrders.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-green-400 flex items-center gap-2">
                    <Receipt className="w-4 h-4" />
                    <span>فیش‌های پرداخت سفارشات مستقیم ({pendingReceiptOrders.length})</span>
                  </h3>

                  <div className="space-y-3">
                    {pendingReceiptOrders.map((order) => (
                      <div
                        key={order.id}
                        className="bg-slate-950 p-5 rounded-2xl border border-slate-800 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6 hover:border-slate-700 transition-all"
                      >
                        <div className="flex items-start gap-4">
                          {order.cardToCardDetails?.receiptImageUrl ? (
                            <div
                              onClick={() => setSelectedReceiptOrder(order)}
                              className="w-20 h-20 rounded-2xl overflow-hidden border border-slate-700 bg-slate-900 shrink-0 cursor-pointer group relative"
                              title="مشاهده تصویر بزرگ فیش"
                            >
                              <img src={order.cardToCardDetails.receiptImageUrl} alt="Receipt" className="w-full h-full object-cover group-hover:scale-110 transition-transform" />
                              <div className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity text-[var(--cs-white)]">
                                <Eye className="w-5 h-5" />
                              </div>
                            </div>
                          ) : (
                            <div className="w-20 h-20 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-500">
                              <Receipt className="w-8 h-8" />
                            </div>
                          )}

                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-black text-white">{order.orderNumber}</span>
                              <span className="bg-green-500/20 text-green-300 text-[10px] font-bold px-2 py-0.5 rounded-full border border-green-500/30">
                                واریز کارت به کارت
                              </span>
                            </div>

                            <p className="text-xs text-slate-300">
                              خریدار: <strong className="text-white">{order.user?.name || order.user?.displayName} ({order.user?.phone})</strong>
                            </p>

                            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 font-mono pt-1">
                              <span>کد ارجاع: <strong className="text-green-400">{order.cardToCardDetails?.trackingNumber || 'ثبت نشده'}</strong></span>
                              <span>•</span>
                              <span>کارت مبدا: <strong className="text-slate-200">{order.cardToCardDetails?.senderCardLast4 || '----'}</strong></span>
                              <span>•</span>
                              <span>ناشر: <strong className="text-slate-200">{order.cardToCardDetails?.vendorName || 'مرکزی'}</strong></span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between lg:justify-end gap-4 w-full lg:w-auto pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-800">
                          <div className="text-right lg:text-left">
                            <span className="text-[10px] text-slate-400 block">مبلغ واریزی فیش:</span>
                            <span className="text-lg font-black text-green-400">{formatToman(order.finalPayableToman)}</span>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => setSelectedReceiptOrder(order)}
                              className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1 transition-colors"
                            >
                              <Eye className="w-4 h-4" />
                              <span>بررسی فیش</span>
                            </button>

                            <button
                              onClick={() => handleApproveOrderReceipt(order.id)}
                              className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2.5 px-4 rounded-xl text-xs flex items-center gap-1.5 transition-colors shadow-lg shadow-emerald-600/20"
                            >
                              <Check className="w-4 h-4" />
                              <span>تایید واریز</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 2. INSTALLMENT STAGE RECEIPTS */}
              {(receiptSubFilter === 'all' || receiptSubFilter === 'installments') && pendingInstallments.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-green-400 flex items-center gap-2">
                    <CreditCard className="w-4 h-4" />
                    <span>فیش‌های اقساط پروژه‌ها ({pendingInstallments.length})</span>
                  </h3>

                  <div className="space-y-3">
                    {pendingInstallments.map((inst) => (
                      <div
                        key={`${inst.orderId}_${inst.stageNumber}`}
                        className="bg-slate-950 p-5 rounded-2xl border border-slate-800 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6 hover:border-slate-700 transition-all"
                      >
                        <div className="flex items-start gap-4">
                          {inst.receiptImageUrl ? (
                            <div
                              onClick={() => setSelectedInstallment(inst)}
                              className="w-20 h-20 rounded-2xl overflow-hidden border border-slate-700 bg-slate-900 shrink-0 cursor-pointer group relative"
                              title="مشاهده تصویر بزرگ فیش"
                            >
                              <img src={inst.receiptImageUrl} alt="Receipt" className="w-full h-full object-cover group-hover:scale-110 transition-transform" />
                              <div className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity text-[var(--cs-white)]">
                                <Eye className="w-5 h-5" />
                              </div>
                            </div>
                          ) : (
                            <div className="w-20 h-20 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-500">
                              <CreditCard className="w-8 h-8" />
                            </div>
                          )}

                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-black text-white">{inst.campaignTitle}</span>
                              <span className="bg-lime-500/20 text-lime-300 text-[10px] font-bold px-2 py-0.5 rounded-full border border-lime-500/30">
                                {inst.stageName}
                              </span>
                            </div>

                            <p className="text-xs text-slate-300">
                              سفارش #{inst.orderNumber} • خریدار: <strong className="text-white">{inst.customerName} ({inst.customerPhone})</strong>
                            </p>

                            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 font-mono pt-1">
                              <span>کد پیگیری فیش: <strong className="text-green-400">{inst.trackingCode || 'ثبت شده'}</strong></span>
                              <span>•</span>
                              <span>موعد: <strong className="text-slate-200">{inst.dueDateFa}</strong></span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between lg:justify-end gap-4 w-full lg:w-auto pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-800">
                          <div className="text-right lg:text-left">
                            <span className="text-[10px] text-slate-400 block">مبلغ این قسط:</span>
                            <span className="text-lg font-black text-green-400">{formatToman(inst.amountToman)}</span>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => setSelectedInstallment(inst)}
                              className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1 transition-colors"
                            >
                              <Eye className="w-4 h-4" />
                              <span>بررسی فیش</span>
                            </button>

                            <button
                              onClick={() => handleApproveInstallment(inst.orderId, inst.stageNumber)}
                              className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2.5 px-4 rounded-xl text-xs flex items-center gap-1.5 transition-colors shadow-lg shadow-emerald-600/20"
                            >
                              <Check className="w-4 h-4" />
                              <span>تایید قسط</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

            </div>
          )}
        </div>
      )}

      {/* Tab 2: Campaigns Overview */}
      {activeTab === 'campaigns' && (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-6 animate-in fade-in">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Flame className="w-5 h-5 text-green-500" />
            <span>وضعیت لحظه‌ای پروژه‌های کیک‌استارتر فعال</span>
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {campaigns.map((camp) => (
              <div key={camp.id} className="bg-slate-950 p-6 rounded-2xl border border-slate-800 space-y-4">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-bold text-white text-base">{camp.titleFa}</h3>
                    <span className="text-xs text-green-400">ناشر: {camp.vendor?.nameFa}</span>
                  </div>
                  <span className="bg-emerald-500/20 text-emerald-400 text-xs font-bold px-2.5 py-1 rounded-full border border-emerald-500/30">
                    فعال
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                    <span className="text-[10px] text-slate-400 block">جمع‌آوری شده:</span>
                    <strong className="text-green-400 font-bold">{formatToman(camp.raisedToman)}</strong>
                  </div>
                  <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                    <span className="text-[10px] text-slate-400 block">تعداد حامیان:</span>
                    <strong className="text-white font-bold">{formatNumberFa(camp.backersCount)} نفر</strong>
                  </div>
                  <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                    <span className="text-[10px] text-slate-400 block">استرچ‌گل‌ها:</span>
                    <strong className="text-emerald-400 font-bold">{camp.stretchGoals.filter(s => s.isUnlocked).length} باز شده</strong>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal 1: Review Direct Order Receipt */}
      {selectedReceiptOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm animate-in fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-lg w-full space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Receipt className="w-5 h-5 text-green-400" />
                <span>بررسی فیش سفارش {selectedReceiptOrder.orderNumber}</span>
              </h3>
              <button
                onClick={() => setSelectedReceiptOrder(null)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            {selectedReceiptOrder.cardToCardDetails?.receiptImageUrl && (
              <div className="rounded-2xl overflow-hidden border border-slate-700 bg-slate-950 max-h-72 flex items-center justify-center">
                <img
                  src={selectedReceiptOrder.cardToCardDetails.receiptImageUrl}
                  alt="Receipt Full"
                  className="max-h-72 object-contain"
                />
              </div>
            )}

            <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">خریدار:</span>
                <span className="text-white font-bold">{selectedReceiptOrder.user?.name || selectedReceiptOrder.user?.displayName} ({selectedReceiptOrder.user?.phone})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">مبلغ سفارش:</span>
                <span className="text-green-400 font-bold">{formatToman(selectedReceiptOrder.finalPayableToman)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">شماره ارجاع / پیگیری:</span>
                <span className="text-white font-mono">{selectedReceiptOrder.cardToCardDetails?.trackingNumber}</span>
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <button
                onClick={() => handleRejectOrderReceipt(selectedReceiptOrder.id)}
                className="flex-1 bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-600/30 py-3 rounded-xl text-xs font-bold transition-colors"
              >
                رد فیش واریزی
              </button>
              <button
                onClick={() => handleApproveOrderReceipt(selectedReceiptOrder.id)}
                className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white py-3 rounded-xl text-xs font-black transition-colors shadow-lg shadow-emerald-600/20"
              >
                تایید نهایی و صدور حواله
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Review Installment Stage Receipt */}
      {selectedInstallment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm animate-in fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-lg w-full space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-green-400" />
                <span>بررسی فیش {selectedInstallment.stageName} (سفارش #{selectedInstallment.orderNumber})</span>
              </h3>
              <button
                onClick={() => setSelectedInstallment(null)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            {selectedInstallment.receiptImageUrl && (
              <div className="rounded-2xl overflow-hidden border border-slate-700 bg-slate-950 max-h-72 flex items-center justify-center">
                <img
                  src={selectedInstallment.receiptImageUrl}
                  alt="Receipt Full"
                  className="max-h-72 object-contain"
                />
              </div>
            )}

            <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">عنوان بازی:</span>
                <span className="text-white font-bold">{selectedInstallment.campaignTitle}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">خریدار:</span>
                <span className="text-white font-bold">{selectedInstallment.customerName} ({selectedInstallment.customerPhone})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">مبلغ قسط:</span>
                <span className="text-green-400 font-bold">{formatToman(selectedInstallment.amountToman)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">شماره ارجاع / پیگیری:</span>
                <span className="text-white font-mono">{selectedInstallment.trackingCode || 'ثبت شده'}</span>
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <button
                onClick={() => handleRejectInstallment(selectedInstallment.orderId, selectedInstallment.stageNumber)}
                className="flex-1 bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-600/30 py-3 rounded-xl text-xs font-bold transition-colors"
              >
                رد فیش قسط
              </button>
              <button
                onClick={() => handleApproveInstallment(selectedInstallment.orderId, selectedInstallment.stageNumber)}
                className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white py-3 rounded-xl text-xs font-black transition-colors shadow-lg shadow-emerald-600/20"
              >
                تایید قسط و تغییر به تسویه شده
              </button>
            </div>
          </div>
        </div>
      )}


    </div>
  );
};
