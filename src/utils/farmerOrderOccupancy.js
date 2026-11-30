/** Order statuses that still hold rented area on the field (shown as occupied). */
export const FIELD_OCCUPYING_ORDER_STATUSES = ['pending', 'active', 'shipped'];

/** Orders that receive a share when farmer declares field harvest. */
export const FIELD_HARVEST_ORDER_STATUSES = ['active', 'shipped'];

export function normalizeOrderFieldId(order) {
  const fid = order?.field_id ?? order?.fieldId ?? order?.field?.id;
  return fid != null ? String(fid) : null;
}

export function orderQuantityM2(order) {
  const qtyRaw = order?.quantity ?? order?.area_rented ?? order?.area ?? 0;
  const qty = typeof qtyRaw === 'string' ? parseFloat(qtyRaw) : qtyRaw;
  return Number.isFinite(qty) && qty > 0 ? qty : 0;
}

export function filterOrdersForField(orders, fieldId, statuses) {
  const fid = String(fieldId);
  const allowed = new Set(statuses.map((s) => s.toLowerCase()));
  return (orders || []).filter((o) => {
    if (normalizeOrderFieldId(o) !== fid) return false;
    return allowed.has(String(o?.status || '').toLowerCase());
  });
}

export function sumOrderAreaM2(orders) {
  return (orders || []).reduce((sum, o) => sum + orderQuantityM2(o), 0);
}

function normalizeHarvestDateKey(value) {
  if (!value) return '';
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const str = String(value).trim();
  if (!str) return '';
  if (str.includes('T') || /\d{4}-\d{2}-\d{2} /.test(str)) {
    const parsed = new Date(str);
    if (!Number.isNaN(parsed.getTime())) {
      const y = parsed.getFullYear();
      const m = String(parsed.getMonth() + 1).padStart(2, '0');
      const d = String(parsed.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  }
  const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : str;
}

/**
 * Match an order to a selected harvest date.
 * Dated orders only count on their harvest slot.
 * Undated orders only count when the field has a single harvest slot (legacy).
 */
export function orderMatchesHarvestDate(order, selectedHarvestDate, harvestEntryCount = 0) {
  if (!selectedHarvestDate) return true;
  const orderHarvestDate = normalizeHarvestDateKey(
    order?.selected_harvest_date ?? order?.selectedHarvestDate
  );
  if (orderHarvestDate) return orderHarvestDate === selectedHarvestDate;
  return harvestEntryCount <= 1;
}

export function getFieldOccupancyFromOrders(orders, fieldId, selectedHarvestDate = null, harvestEntryCount = 0) {
  let occupying = filterOrdersForField(orders, fieldId, FIELD_OCCUPYING_ORDER_STATUSES);
  if (selectedHarvestDate) {
    occupying = occupying.filter((o) =>
      orderMatchesHarvestDate(o, selectedHarvestDate, harvestEntryCount)
    );
  }
  return {
    occupyingOrders: occupying,
    occupiedM2: sumOrderAreaM2(occupying),
  };
}

export function getFieldHarvestOrders(orders, fieldId, selectedHarvestDate = null, harvestEntryCount = 0) {
  let list = filterOrdersForField(orders, fieldId, FIELD_HARVEST_ORDER_STATUSES);
  if (selectedHarvestDate) {
    list = list.filter((o) => orderMatchesHarvestDate(o, selectedHarvestDate, harvestEntryCount));
  }
  return list;
}

/**
 * Harvest is always allowed for the farmer.
 * Active/shipped rentals get a share; with no buyers the total is recorded only (not distributed).
 * Pass selectedHarvestDate to scope the message to one harvest slot.
 */
export function harvestEligibilityMessage(orders, fieldId, selectedHarvestDate = null, harvestEntryCount = 0) {
  const harvest = getFieldHarvestOrders(orders, fieldId, selectedHarvestDate, harvestEntryCount);

  if (harvest.length > 0) {
    const m2 = sumOrderAreaM2(harvest);
    const dateHint = selectedHarvestDate ? ' for this harvest date' : '';
    return {
      canHarvest: true,
      hasBuyers: true,
      text: `${harvest.length} active rental${harvest.length !== 1 ? 's' : ''} (${m2} m²)${dateHint} — harvest will be shared by rented area.`,
    };
  }

  return {
    canHarvest: true,
    hasBuyers: false,
    text: selectedHarvestDate
      ? 'No active buyers for this harvest date — enter total harvest to close this slot. Nothing is distributed until someone rents.'
      : 'No active buyers — enter total harvest to close this season. Nothing is distributed until someone rents.',
  };
}
