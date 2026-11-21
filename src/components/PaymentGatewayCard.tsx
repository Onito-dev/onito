import Image from 'next/image';
import { Check } from 'lucide-react';
import type { StorePaymentMethod } from '../types';
import { productGatewayNames } from '../lib/product-gateways';
import { formatNumberFa, formatToman } from '../lib/utils';

const logos = {
  card_to_card: { src: '/brand/onito-mark.png', width: 24, height: 18 },
  digipay: { src: '/payment/digipay.svg', width: 22, height: 22 },
  torob_pay: { src: '/payment/torob-pay.svg', width: 22, height: 22 },
};

interface PaymentGatewayCardProps {
  gateway: StorePaymentMethod;
  selected: boolean;
  totalToman: number;
  fee?: { percent: number; amountToman: number };
  onSelect: () => void;
  radio?: { name: string; disabled: boolean };
}

export function PaymentGatewayCard({
  gateway, selected, totalToman, fee, onSelect, radio,
}: PaymentGatewayCardProps) {
  const title = gateway === 'card_to_card' ? 'کارت‌به‌کارت اونیتو' : `پرداخت اقساطی با ${productGatewayNames[gateway]}`;
  const cardProps = {
    className: 'payment-gateway-card',
    'data-gateway': gateway,
    'data-selected': selected,
  };
  const content = (
    <>
      <span className="payment-gateway-logo">
        <Image {...logos[gateway]} alt="" />
      </span>
      <span className="payment-gateway-content">
        <strong>{title}</strong>
        <span className="payment-gateway-pricing">
          <span className="payment-gateway-total">{formatToman(totalToman)}</span>
          {fee && fee.percent > 0 && (
            <span className="payment-gateway-fee">کارمزد {formatNumberFa(fee.percent)}٪ ({formatToman(fee.amountToman)})</span>
          )}
        </span>
      </span>
      <span className="payment-gateway-indicator" aria-hidden="true">
        {selected && <Check size={12} strokeWidth={3} />}
      </span>
    </>
  );

  if (radio) {
    return (
      <label {...cardProps}>
        <input className="sr-only" type="radio" name={radio.name} checked={selected} disabled={radio.disabled} onChange={onSelect} />
        {content}
      </label>
    );
  }

  return <button {...cardProps} type="button" aria-pressed={selected} onClick={onSelect}>{content}</button>;
}
