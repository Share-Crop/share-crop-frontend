const EPS = 0.000001;

function toFiniteNumber(value) {
  if (value == null || value === '') return null;
  const n = typeof value === 'number' ? value : parseFloat(String(value).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

function normalizeBool(value, fallback = true) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  const s = String(value).trim().toLowerCase();
  if (['false', '0', 'no'].includes(s)) return false;
  if (['true', '1', 'yes'].includes(s)) return true;
  return fallback;
}

function normalizeHarvestDate(raw) {
  if (!raw) return '';
  const s = String(raw).trim();
  if (!s) return '';
  const match = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : s;
}

function normalizeAreaUnitRaw(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return 'sqm';
  if (['m²', 'm2', 'sqm', 'square meter', 'square meters'].includes(s)) return 'sqm';
  if (['sqft', 'sq ft', 'sq. ft', 'ft2', 'ft²', 'square foot', 'square feet'].includes(s)) return 'sqft';
  if (['acre', 'acres'].includes(s)) return 'acres';
  if (['hectare', 'hectares', 'ha'].includes(s)) return 'hectares';
  return s;
}

function oneUnitInM2(rawUnit) {
  const unit = normalizeAreaUnitRaw(rawUnit);
  if (unit === 'sqft') return 0.092903;
  if (unit === 'acres') return 4046.8564224;
  if (unit === 'hectares') return 10000;
  return 1;
}

function baseFieldPricePerM2(field, selectedSellingPrice, baseSellingPrice) {
  const basePerM2 = toFiniteNumber(field?.price_per_m2 ?? field?.pricePerM2);
  if (basePerM2 != null && baseSellingPrice != null && Math.abs(baseSellingPrice) > EPS && selectedSellingPrice != null) {
    return Number((basePerM2 * (selectedSellingPrice / baseSellingPrice)).toFixed(6));
  }

  const totalProduction = toFiniteNumber(field?.total_production ?? field?.totalProduction);
  const fieldSize = toFiniteNumber(
    field?.field_size ??
    field?.fieldSize ??
    field?.total_area ??
    field?.totalArea ??
    field?.area_m2 ??
    field?.total_area_m2
  );
  if (selectedSellingPrice == null || totalProduction == null || fieldSize == null || fieldSize <= 0) return basePerM2 ?? 0;

  const productionPerFieldUnit = totalProduction / fieldSize;
  const pricePerFieldAreaUnit = selectedSellingPrice * productionPerFieldUnit;
  const m2PerUnit = oneUnitInM2(field?.field_size_unit ?? field?.fieldSizeUnit ?? field?.unit);
  if (m2PerUnit <= 0) return Number(pricePerFieldAreaUnit.toFixed(6));
  return Number((pricePerFieldAreaUnit / m2PerUnit).toFixed(6));
}

export function normalizeHarvestDateEntry(entry) {
  if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
    const date = normalizeHarvestDate(entry.date);
    const label = entry.label == null ? '' : String(entry.label);
    const rawSellingPrice =
      entry.sellingPrice ??
      entry.customSellingPrice ??
      entry.custom_price ??
      entry.customPrice ??
      entry.price ??
      '';
    const normalizedSellingPrice = rawSellingPrice == null || rawSellingPrice === '' ? '' : String(rawSellingPrice);
    const keepSamePrice = normalizeBool(
      entry.keepSamePrice ?? entry.useSamePrice,
      normalizedSellingPrice === ''
    );
    return {
      date,
      label,
      keepSamePrice,
      sellingPrice: keepSamePrice ? '' : normalizedSellingPrice,
    };
  }

  return {
    date: normalizeHarvestDate(entry),
    label: '',
    keepSamePrice: true,
    sellingPrice: '',
  };
}

export function normalizeHarvestDateList(list) {
  if (!Array.isArray(list) || list.length === 0) {
    return [{ date: '', label: '', keepSamePrice: true, sellingPrice: '' }];
  }
  return list.map((entry) => normalizeHarvestDateEntry(entry));
}

export function serializeHarvestDateList(list) {
  return normalizeHarvestDateList(list)
    .filter((entry) => entry.date && entry.date.trim() !== '')
    .map((entry) => {
      const out = {
        date: entry.date,
        label: entry.label || '',
      };
      if (entry.keepSamePrice === false) {
        out.keepSamePrice = false;
        out.sellingPrice = entry.sellingPrice == null ? '' : String(entry.sellingPrice);
      } else {
        out.keepSamePrice = true;
      }
      return out;
    });
}

export function harvestDateUsesSharedPrice(entry) {
  const normalized = normalizeHarvestDateEntry(entry);
  return normalized.keepSamePrice !== false || toFiniteNumber(normalized.sellingPrice) == null;
}

export function findHarvestDateEntry(list, selectedHarvestDate) {
  const selectedYmd = normalizeHarvestDate(
    typeof selectedHarvestDate === 'object' && selectedHarvestDate != null
      ? selectedHarvestDate.date
      : selectedHarvestDate
  );
  if (!selectedYmd) return null;
  return normalizeHarvestDateList(list).find((entry) => entry.date === selectedYmd) || null;
}

export function getHarvestDateSellingPrice(entry, fallbackPrice) {
  const fallback = toFiniteNumber(fallbackPrice);
  const normalized = normalizeHarvestDateEntry(entry);
  if (!harvestDateUsesSharedPrice(normalized)) {
    return toFiniteNumber(normalized.sellingPrice) ?? fallback ?? 0;
  }
  return fallback ?? 0;
}

export function getEffectiveHarvestPricing(field, selectedHarvestDate = null) {
  const baseSellingPrice = toFiniteNumber(field?.price ?? field?.sellingPrice);
  const harvestEntry = findHarvestDateEntry(field?.harvest_dates ?? field?.harvestDates, selectedHarvestDate);
  const sellingPrice = getHarvestDateSellingPrice(harvestEntry, baseSellingPrice);
  const pricePerM2 = baseFieldPricePerM2(field, sellingPrice, baseSellingPrice);

  return {
    harvestEntry,
    usesSharedPrice: harvestDateUsesSharedPrice(harvestEntry),
    sellingPrice: sellingPrice ?? 0,
    pricePerM2: pricePerM2 ?? 0,
  };
}
