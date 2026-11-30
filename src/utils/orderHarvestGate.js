import { getTodayYmdLocal, toHarvestYmd } from './harvestProgress';

/**
 * First usable harvest calendar day on the order (YYYY-MM-DD), or null.
 */
export function getOrderHarvestYmd(order) {
  if (!order) return null;
  const raw =
    order.order_selected_harvest_date ??
    order.delivery_date ??
    order.selected_harvest_date ??
    order.harvest_date ??
    null;
  if (raw == null || raw === '') return null;
  return toHarvestYmd(raw);
}

/** Shipped / Completed allowed only when harvest day exists and today is on or after that day. */
export function canSelectShippedOrCompletedStatus(order) {
  const h = getOrderHarvestYmd(order);
  if (!h) return false;
  const today = getTodayYmdLocal();
  return today >= h;
}
