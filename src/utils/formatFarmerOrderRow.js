import { getProductIcon } from './productIcons';
import { getOrderHarvestYmd } from './orderHarvestGate';
import { formatHarvestDate } from './harvestProgress';
import { isPastSeasonOrder } from './pastSeasonOrder';
import { getEstimatedDeliveryLeadDays } from './fieldEstimatedDelivery';

export const ORDER_STATUS_LABELS = {
  pending: 'Pending',
  active: 'Active',
  shipped: 'Shipped',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export function normalizeOrderStatus(status) {
  const s = String(status || '').trim().toLowerCase();
  return ORDER_STATUS_LABELS[s] ? s : 'active';
}

export function orderProductIconSrc(order) {
  return getProductIcon(order?.subcategory || order?.crop_type || order?.category);
}

/** Progress bar must use the order's locked harvest date, never the relisted field schedule. */
export function orderHarvestProgressItem(order) {
  const ymd = order?.order_selected_harvest_date || order?.delivery_date || null;
  const label = order?.selected_harvest_label || '';
  return {
    ...order,
    lock_order_harvest: true,
    order_selected_harvest_date: ymd,
    selected_harvest_date: ymd,
    harvest_date: ymd,
    delivery_date: ymd,
    selected_harvests: ymd ? [{ date: ymd, label }] : [],
    harvest_dates: ymd ? [{ date: ymd, label }] : [],
  };
}

/**
 * Extract delivery address from order notes (map checkout: `Shipping: Delivery | Address: ...`
 * or `| Deliver to: ...`; also splits on `|` and scans segments).
 */
export function parseDeliveryAddressFromNotes(notes) {
  if (notes == null || typeof notes !== 'string') return '';
  const trimmed = notes.trim();
  if (!trimmed) return '';
  if (trimmed.includes('|')) {
    const parts = trimmed.split('|').map((p) => p.trim());
    for (const p of parts) {
      const m = p.match(/^Address:\s*(.+)$/i) || p.match(/^Deliver to:\s*(.+)$/i);
      if (m?.[1]) return m[1].trim();
    }
  }
  const patterns = [
    /\|\s*Address:\s*(.+)$/i,
    /\|\s*Deliver to:\s*(.+)$/i,
    /Address:\s*(.+)$/i,
    /Deliver to:\s*(.+)$/i,
  ];
  for (const re of patterns) {
    const m = trimmed.match(re);
    if (m?.[1]) return m[1].trim();
  }
  return '';
}

export function isDeliveryMode(order) {
  const m = String(order?.mode_of_shipping || '').toLowerCase();
  return m === 'delivery' || m.includes('delivery');
}

export function shippingModeLabel(order) {
  const raw = String(order?.mode_of_shipping || '').trim();
  if (!raw) return '—';
  const lower = raw.toLowerCase();
  if (lower === 'pickup' || lower.includes('pickup')) return 'Pickup';
  if (lower === 'delivery' || lower.includes('delivery')) return 'Delivery';
  return raw.replace(/_/g, ' ');
}

/** One line + optional label for the orders table */
export function harvestDateDisplay(order) {
  const ymd = getOrderHarvestYmd(order);
  if (ymd) {
    const dateText = formatHarvestDate(ymd);
    return { dateText, label: (order?.selected_harvest_label || '').trim() || null };
  }
  const onlyLabel = (order?.selected_harvest_label || '').trim();
  if (onlyLabel) {
    return { dateText: onlyLabel, label: null };
  }
  return { dateText: null, label: null };
}

/**
 * Normalize a raw farmer-order API row into the Farm Orders table shape.
 * @param {object} order
 * @param {object} [mergedField]
 */
export function formatFarmerOrderRow(order, mergedField = {}) {
  const rawLeadDays =
    order.estimated_delivery_days ??
    mergedField.estimated_delivery_days;
  const parsedLeadDays =
    rawLeadDays != null && rawLeadDays !== ''
      ? parseInt(String(rawLeadDays), 10)
      : NaN;
  const estimated_delivery_days =
    Number.isFinite(parsedLeadDays) && parsedLeadDays >= 1 ? parsedLeadDays : null;

  const orderHarvestDate = order.selected_harvest_date || null;
  const orderHarvestLabel = order.selected_harvest_label || null;
  const fieldHarvestDates =
    order.field_harvest_dates ??
    mergedField.harvest_dates ??
    mergedField.harvestDates ??
    null;

  const row = {
    name: mergedField.name || order.field_name,
    image: mergedField.image || order.image_url,
    category: order.crop_type || mergedField.category,
    id: order.id,
    field_name: order.field_name || mergedField.name || 'Unknown Field',
    buyer_name: order.buyer_name || 'Unknown Buyer',
    buyer_email: order.buyer_email || '',
    area_rented: `${order.quantity || 0} m²`,
    quantity: Number(order.quantity) || 0,
    total_cost: Number(order.total_price ?? order.total_cost) || 0,
    status: normalizeOrderStatus(order.status),
    created_at: order.created_at,
    order_created_at: order.created_at,
    field_created_at:
      order.field_created_at ||
      order.fieldCreatedAt ||
      mergedField.created_at ||
      mergedField.createdAt ||
      null,
    crop_type: order.crop_type || mergedField.category || 'Mixed',
    subcategory: order.subcategory || order.sub_category || mergedField.subcategory || null,
    price_per_unit: Number(order.price_per_m2) || 0,
    location: order.location || mergedField.location || 'Unknown',
    delivery_date: orderHarvestDate,
    estimated_delivery_days:
      estimated_delivery_days ?? getEstimatedDeliveryLeadDays({ ...mergedField, ...order }, 2),
    order_selected_harvest_date: orderHarvestDate,
    selected_harvest_date: orderHarvestDate,
    selected_harvest_label: orderHarvestLabel,
    selected_harvests: orderHarvestDate
      ? [{ date: orderHarvestDate, label: orderHarvestLabel || '' }]
      : [],
    harvest_date: orderHarvestDate,
    harvest_dates: orderHarvestDate
      ? [{ date: orderHarvestDate, label: orderHarvestLabel || '' }]
      : [],
    field_harvest_dates: fieldHarvestDates,
    current_field_harvest_dates: fieldHarvestDates,
    mode_of_shipping: order.mode_of_shipping || 'delivery',
    field_id: order.field_id,
    farm_id: order.farm_id || mergedField.farm_id || mergedField.farmId || null,
    notes: order.notes ?? null,
    total_production:
      order.total_production ??
      mergedField.total_production ??
      mergedField.totalProduction ??
      null,
    total_production_unit:
      order.total_production_unit ||
      mergedField.total_production_unit ||
      mergedField.total_productionUnit ||
      'kg',
    total_area_m2:
      order.total_area_m2 ??
      mergedField.total_area_m2 ??
      mergedField.totalAreaM2 ??
      order.total_area ??
      mergedField.total_area ??
      null,
    operational_status:
      order.operational_status ||
      mergedField.operational_status ||
      'growing',
    last_season_yield:
      order.last_season_yield ??
      mergedField.last_season_yield ??
      null,
    field_harvest_total: order.field_harvest_total ?? null,
    harvest_unit: order.harvest_unit || null,
    harvest_declared_at: order.harvest_declared_at || null,
    harvest_allocated_qty: order.harvest_allocated_qty ?? null,
    harvest_estimated_qty: order.harvest_estimated_qty ?? null,
    delivery_address: parseDeliveryAddressFromNotes(order.notes),
    pending_refund_request_id: order.pending_refund_request_id || null,
    pending_refund_request_reason: order.pending_refund_request_reason || null,
    lock_order_harvest: true,
    is_past_season: false,
  };

  return {
    ...row,
    is_past_season: isPastSeasonOrder(row),
  };
}
