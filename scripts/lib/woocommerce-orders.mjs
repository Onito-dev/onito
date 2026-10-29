const shellTitle = /^Installment #(\d+) for Order #(\d+)$/;

/** A payment shell is identified by its complete source label, never by price/customer alone. */
export function installmentShell(item) {
  const match = String(item.order_item_name ?? '').trim().match(shellTitle);
  return match ? { number: Number(match[1]), parentId: Number(match[2]) } : null;
}

export function legacyInstallmentGroups(orders, itemByOrder) {
  const byId = new Map(orders.map(order => [Number(order.id), order]));
  const groups = new Map();
  for (const child of orders) {
    const items = itemByOrder.get(child.id) ?? [];
    const shell = items.length === 1 ? installmentShell(items[0]) : null;
    if (!shell || shell.number < 2 || shell.parentId === Number(child.id)) continue;
    const parent = byId.get(shell.parentId);
    // Guest records need address verification and are left for manual review.
    if (!parent || !parent.customer_id || parent.customer_id !== child.customer_id) continue;
    const group = groups.get(shell.parentId) ?? { parent, children: [] };
    group.children.push({ ...child, number: shell.number });
    groups.set(shell.parentId, group);
  }
  for (const [id, group] of groups) {
    const parentItems = itemByOrder.get(group.parent.id) ?? [];
    const children = group.children.sort((a, b) => a.number - b.number);
    const invoice = parentItems.reduce((sum, item) => sum + Math.round(Number(item.line_subtotal ?? item.line_total ?? 0)), 0);
    const stagesTotal = [group.parent, ...children].reduce((sum, order) => sum + Math.round(Number(order.total_amount)), 0);
    if (parentItems.length !== 1 || installmentShell(parentItems[0]) ||
        children.some((child, index) => child.number !== index + 2) ||
        invoice <= 0 || Math.abs(invoice - stagesTotal) > 1) {
      groups.delete(id);
    } else group.invoice = invoice;
  }
  return groups;
}

export function importedOrderStatus(status) {
  const statuses = {
    'wc-pending': ['pending', 'pending_payment'],
    'wc-on-hold': ['pending', 'in_review'],
    'wc-processing': ['pending', 'processing'],
    'wc-completed': ['paid', 'completed'],
    'wc-partially-paid': ['partially_paid', 'pending_payment'],
    'wc-cancelled': ['rejected', 'cancelled'],
    'wc-refunded': ['refunded', 'refunded'],
    'wc-failed': ['rejected', 'pending_payment'],
    trash: ['rejected', 'cancelled'],
  };
  // An unrecognized plugin status is not evidence that a purchase was cancelled.
  return statuses[status] ?? ['pending', 'in_review'];
}
