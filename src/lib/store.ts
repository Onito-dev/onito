import {
  mockCampaigns,
  mockGames,
  mockInitialOrders,
  mockUser,
  mockVendors,
} from '../data/mockData';
import type {
  BoardGame,
  KickstarterCampaign,
  Order,
  Vendor,
} from '../types';

/**
 * Small runtime store used by the demo API routes.
 *
 * The catalog is initialized from the existing fixtures and is deliberately
 * kept behind a single module so moving from the Vite/Express server to Next
 * route handlers does not change the API contract.
 */
export interface OnitoStore {
  games: BoardGame[];
  campaigns: KickstarterCampaign[];
  vendors: Vendor[];
  orders: Order[];
}

const clone = <T,>(value: T): T => structuredClone(value);

const createStore = (): OnitoStore => ({
  games: clone(mockGames),
  campaigns: clone(mockCampaigns),
  vendors: clone(mockVendors),
  orders: clone(mockInitialOrders),
});

type GlobalWithOnitoStore = typeof globalThis & {
  __onitoStore?: OnitoStore;
};

const globalForStore = globalThis as GlobalWithOnitoStore;

export const store = globalForStore.__onitoStore ?? createStore();

// Preserve in-memory changes while Next refreshes route modules in development.
if (process.env.NODE_ENV !== 'production') {
  globalForStore.__onitoStore = store;
}

export const getGameWithVendor = (game: BoardGame): BoardGame => ({
  ...game,
  vendor: store.vendors.find((vendor) => vendor.id === game.vendorId),
});

export const getCampaignWithRelations = (
  campaign: KickstarterCampaign,
): KickstarterCampaign => ({
  ...campaign,
  game: store.games.find((game) => game.id === campaign.gameId),
  vendor: store.vendors.find((vendor) => vendor.id === campaign.vendorId),
});

export function updateCampaignStatsForOrder(order: Order) {
  for (const item of order.items) {
    if (!item.isKickstarter || !item.campaignId) continue;

    const campaign = store.campaigns.find(
      (candidate) => candidate.id === item.campaignId,
    );
    if (!campaign) continue;

    campaign.raisedToman += item.unitPriceToman * item.quantity;
    campaign.backersCount += 1;

    if (item.tierId) {
      const tier = campaign.tiers?.find((candidate) => candidate.id === item.tierId);
      if (tier) tier.backersCount += item.quantity;
    }

    campaign.stretchGoals.forEach((goal) => {
      if (campaign.raisedToman >= goal.amountToman) {
        goal.isUnlocked = true;
      }
    });
  }
}

export { mockUser };
