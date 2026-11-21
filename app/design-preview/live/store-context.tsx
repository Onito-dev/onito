'use client';
import { createContext, useContext, type ComponentProps } from 'react';
import type { BoardGame, CampaignTier, GameEdition, InstallmentPlanConfig, KickstarterCampaign, Order, ProductPaymentGateway, User, Vendor, CartItem, SelectedAddon } from '@/src/types';
import type { Dispatch, SetStateAction } from 'react';
import type { PublicPaymentPlan } from '@/src/lib/payment-plans';
import type { OrdersTrackerView } from '@/src/components/OrdersTrackerView';

export interface PreviewStore {
  games: BoardGame[]; campaigns: KickstarterCampaign[]; vendors: Vendor[];
  loading: boolean; catalogError: boolean; user: User;
  items: CartItem[]; setItems: Dispatch<SetStateAction<CartItem[]>>; cartReady: boolean;
  paymentPlans: PublicPaymentPlan[];
  addGame: (game: BoardGame, edition?: GameEdition, plan?: InstallmentPlanConfig, quantity?: number, addons?: SelectedAddon[], paymentMethod?: import('@/src/types').StorePaymentMethod) => void;
  pledge: (campaign: KickstarterCampaign, tier: CampaignTier, gateway?: ProductPaymentGateway) => void;
  preorder: (campaign: KickstarterCampaign, addons: SelectedAddon[], plan: InstallmentPlanConfig, quantity?: number, gateway?: ProductPaymentGateway) => void;
  selectedCampaign: KickstarterCampaign | null;
  selectGame: (id: string) => void; selectCampaign: (id: string) => void;
  selectedGame: BoardGame | null;
  orders: Order[]; ordersLoading: boolean; ordersError: boolean; refreshOrders: () => void;
  submitReceipt: ComponentProps<typeof OrdersTrackerView>['onUploadReceiptForOrder'];
  orderSuccess: (order: Order) => void;
  cartOpen: boolean; setCartOpen: Dispatch<SetStateAction<boolean>>; toast?: string;
}
const Context = createContext<PreviewStore | null>(null);
export const PreviewStoreProvider = Context.Provider;
export function usePreviewStore() {
  const store = useContext(Context);
  if (!store) throw new Error('PreviewStoreProvider is required');
  return store;
}
