import App from '../../../src/App';

/**
 * `/orders/[id]` — the customer's order detail page.
 *
 * The id travels into the shared App shell (the same component the orders
 * tracker uses), which renders the single order with its items, add-ons,
 * schedule and receipts. The page resolves on its own after a hard refresh,
 * because the detail view falls back to `GET /api/orders/:id`.
 */
export default async function OrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <App route={{ view: 'orders', orderId: id }} />;
}
