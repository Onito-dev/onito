import type { BoardGame, ProductPaymentGateway } from '../types';

export const productGatewayNames: Record<ProductPaymentGateway, string> = {
  torob_pay: 'ترب‌پی',
  digipay: 'دیجی‌پی',
};

const gateways = ['digipay', 'torob_pay'] as const;

export function productGatewayOptions(game: BoardGame, baseToman: number) {
  if (game.isComingSoon || game.preorderCampaign) return [];
  return gatewayOptionsForRates(game.paymentGateways, baseToman);
}

export function gatewayOptionsForRates(rates: BoardGame['paymentGateways'], baseToman: number) {
  return gateways.flatMap(id => {
    const percent = rates?.[id];
    if (typeof percent !== 'number' || !Number.isFinite(percent) || percent < 0 || percent > 100) return [];
    const feeToman = Math.round(baseToman * Math.round(percent * 100) / 10000);
    return [{ id, name: productGatewayNames[id], percent, feeToman, totalToman: baseToman + feeToman }];
  });
}
