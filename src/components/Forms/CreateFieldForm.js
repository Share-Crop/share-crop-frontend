import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Box,
  TextField,
  Button,
  Typography,
  IconButton,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Paper,
  InputAdornment,
  FormControlLabel,
  RadioGroup,
  Radio,
  Checkbox,
  Alert,
  AlertTitle,
  Autocomplete,
  Chip,
  ToggleButton,
  ToggleButtonGroup,
  Stack,
} from '@mui/material';
import dayjs from 'dayjs';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { DatePicker, LocalizationProvider, PickersDay } from '@mui/x-date-pickers';

import {
  Close,
  LocationOn,
  Add,
  Remove,
  Agriculture,
  Grass,
  Nature,
  LocalFlorist,
  Park,
  Terrain,
  Yard
} from '@mui/icons-material';
import { styled } from '@mui/material/styles';
import LocationPicker from './LocationPicker';
import { useAuth } from '../../contexts/AuthContext';
import supabase from '../../services/supabase';
import { v4 as uuidv4 } from 'uuid';
import { userDocumentsService } from '../../services/userDocuments';
import { useNavigate } from 'react-router-dom';
import farmsService from '../../services/farms';
import { getProductIcon, getProductImageUrlForStorage } from '../../utils/productIcons';
import { FIELD_CATEGORY_DATA, fetchFieldCategoryData, getCreateFieldSubcategories } from '../../utils/fieldCategoryData';
import { resolveEmojiForTitle } from '../../utils/subcategoryEmojis';
import {
  getVariantGroup,
  getSubcategorySelectValue,
  isValidVariantValue,
} from '../../utils/productSubcategoryVariants';
import api from '../../services/api';
import {
  normalizeTotalProductionUnit,
  perAreaUnitSuffixWithFieldArea,
  pricePerM2FromFieldAreaPrice,
  usdPerProductionUnitSuffix,
  productionUnitLabel,
} from '../../utils/fieldProductionUnits';
import {
  fieldHasOngoingPurchase,
  normalizeOrdersArray,
  getFieldIdForOrderMatching,
  orderStatusBlocksFieldOrFarmDelete,
} from '../../utils/fieldEditRestrictions';
import { inferQuantitySellPercentFromField, derivedSellQuantityFromPercent } from '../../utils/fieldSellPercent';
import { toM2 } from '../../utils/rentedFieldModels';
import { orderService } from '../../services/orders';
import { ISO2_COUNTRY_OPTIONS } from '../../data/isoCountryOptions';
import {
  deriveShippingScopeEnum,
  normalizeIso2,
  normalizeShippingDestinations,
  shippingDestinationsSummary,
  buildShippingDestinationsFromUi,
  emptyShippingCityRow,
} from '../../utils/shippingDestinations';
import ShippingCityAutocomplete from './ShippingCityAutocomplete';
import ShippingStateAutocomplete from './ShippingStateAutocomplete';
import { getTodayYmdLocal, toHarvestYmd } from '../../utils/harvestProgress';
import {
  normalizeHarvestDateList,
  normalizeHarvestDateEntry,
  serializeHarvestDateList,
  harvestDateUsesSharedPrice,
} from '../../utils/harvestDatePricing';

/** Numeric inputs that must not go negative (field size, pricing, rent). */
const NON_NEGATIVE_NUMERIC_FIELDS = new Set([
  'fieldSize',
  'totalProduction',
  'distributionPrice',
  'retailPrice',
  'sellingPrice',
  'sellingAmount',
  'rent_price_per_month',
]);

/** Editable while purchases are open; all other `handleInputChange` keys stay blocked. */
const ALLOWED_FIELD_EDITS_WHEN_COMMERCIAL_LOCKED = new Set([
  'productName',
  'description',
  'shortDescription',
  'galleryImages',
]);

function clampNonNegativeNumericInput(value) {
  if (value === '' || value == null) return value;
  const s = String(value);
  if (/^-/.test(s)) return s.replace(/^-+/, '') || '';
  const n = parseFloat(s);
  if (!Number.isNaN(n) && n < 0) return '';
  return s;
}

function emptyHarvestDateRow() {
  return { date: '', label: '', keepSamePrice: true, sellingPrice: '' };
}

function normalizeHarvestDateRowsForForm(list) {
  return normalizeHarvestDateList(list).map((entry, index) => (
    index === 0
      ? { ...entry, keepSamePrice: true, sellingPrice: '' }
      : entry
  ));
}

// Custom hook for mobile detection
const useIsMobile = () => {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const checkIsMobile = () => {
      setIsMobile(window.innerWidth <= 768);
    };

    checkIsMobile();
    window.addEventListener('resize', checkIsMobile);

    return () => window.removeEventListener('resize', checkIsMobile);
  }, []);

  return isMobile;
};

// Styled components for SaaS design
const StyledDialog = styled(Dialog)(({ theme, isMobile }) => ({
  '& .MuiDialog-paper': {
    borderRadius: isMobile ? '12px' : '20px',
    boxShadow: '0 20px 60px rgba(0, 0, 0, 0.1)',
    border: '1px solid #e0e7ff',
    maxWidth: isMobile ? 'calc(100vw - 16px)' : '800px',
    width: isMobile ? 'calc(100vw - 16px)' : '800px',
    margin: isMobile ? '8px' : '32px',
    maxHeight: isMobile ? '90vh' : '90vh',
  },
}));

const StyledDialogTitle = styled(DialogTitle)(({ theme, isMobile }) => ({
  background: 'linear-gradient(135deg, #4caf50 0%, #66bb6a 100%)',
  color: 'white',
  fontWeight: 700,
  fontSize: isMobile ? '1.2rem' : '1.5rem',
  textAlign: 'center',
  padding: isMobile ? '16px' : '24px',
  borderRadius: isMobile ? '12px 12px 0 0' : '20px 20px 0 0',
}));

const StyledDialogContent = styled(DialogContent)(({ theme, isMobile }) => ({
  padding: isMobile ? '16px' : '32px',
  background: 'linear-gradient(135deg, #f8fffe 0%, #f1f8e9 100%)',
  maxHeight: isMobile ? '75vh' : '80vh',
  overflowY: 'auto',
}));

const StyledTextField = styled(TextField)(({ theme, isMobile, isSuggested }) => ({
  width: '100%',
  minWidth: 0,
  '& .MuiOutlinedInput-root': {
    borderRadius: isMobile ? '8px' : '12px',
    backgroundColor: isSuggested ? '#f8fafc' : '#ffffff',
    transition: 'all 0.3s ease',
    fontSize: '16px',
    minHeight: isMobile ? 48 : 56,
    height: 'auto',
    '&:not(.Mui-disabled):hover .MuiOutlinedInput-notchedOutline': {
      borderColor: '#c8e6c9',
      boxShadow: isSuggested ? 'none' : '0 4px 12px rgba(76, 175, 80, 0.1)',
    },
    '&.Mui-focused:not(.Mui-disabled) .MuiOutlinedInput-notchedOutline': {
      borderColor: isSuggested ? '#e2e8f0' : '#4caf50',
      borderWidth: isSuggested ? '1px' : '2px',
    },
    '&.Mui-disabled': {
      backgroundColor: '#e8edf3 !important',
      cursor: 'not-allowed',
    },
    '&.Mui-disabled .MuiOutlinedInput-notchedOutline': {
      borderColor: '#94a3b8 !important',
      borderWidth: '1px',
    },
    '&.Mui-disabled:hover': {
      backgroundColor: '#e8edf3 !important',
    },
  },
  '& .MuiInputBase-input': {
    fontStyle: isSuggested ? 'italic' : 'normal',
    color: isSuggested ? '#64748b' : 'inherit',
    cursor: isSuggested ? 'default' : 'text',
    fontSize: '16px',
    lineHeight: 1.5,
    padding: isMobile ? '12px 14px !important' : undefined,
  },
  '& .MuiInputBase-input.Mui-disabled': {
    WebkitTextFillColor: '#475569',
    cursor: 'not-allowed',
  },
  '& .MuiInputLabel-root': {
    color: '#4a5568',
    fontWeight: 500,
    fontSize: isMobile ? '12px' : '14px',
    fontStyle: isSuggested ? 'italic' : 'normal',
    zIndex: 1,
    whiteSpace: 'normal',
    lineHeight: 1.25,
    maxWidth: 'calc(100% - 14px)',
    '&.MuiInputLabel-shrink': {
      maxWidth: 'calc(133% - 32px)',
    },
    '&.Mui-focused': {
      color: isSuggested ? '#4a5568' : '#4caf50',
    },
    '&.Mui-disabled': {
      color: '#64748b',
    },
  },
  '& .MuiInputAdornment-root': {
    fontStyle: isSuggested ? 'italic' : 'normal',
    color: isSuggested ? '#64748b' : undefined,
    whiteSpace: 'nowrap',
    flexShrink: 0,
  },
  '& .MuiOutlinedInput-notchedOutline': {
    border: '2px solid #e8f5e8',
    borderRadius: isMobile ? '8px' : '12px',
    transition: 'all 0.3s ease',
  },
  '& .MuiFormHelperText-root': {
    marginLeft: 0,
    marginRight: 0,
    whiteSpace: 'normal',
    fontSize: isMobile ? '10px' : '12px',
  },
}));

const StyledFormControl = styled(FormControl)(({ theme, isMobile }) => ({
  width: '100%',
  minWidth: 0,
  maxWidth: '100%',
  '& .MuiOutlinedInput-root': {
    borderRadius: isMobile ? '8px' : '12px',
    backgroundColor: '#ffffff',
    transition: 'all 0.3s ease',
    fontSize: isMobile ? '14px' : '16px',
    height: isMobile ? '48px' : '56px',
    '&:not(.Mui-disabled):hover .MuiOutlinedInput-notchedOutline': {
      borderColor: '#c8e6c9',
    },
    '&.Mui-focused:not(.Mui-disabled) .MuiOutlinedInput-notchedOutline': {
      borderColor: '#4caf50',
      borderWidth: '2px',
    },
    '&.Mui-disabled': {
      backgroundColor: '#e8edf3 !important',
      cursor: 'not-allowed',
    },
    '&.Mui-disabled .MuiOutlinedInput-notchedOutline': {
      borderColor: '#94a3b8 !important',
      borderWidth: '1px',
    },
  },
  '& .MuiInputLabel-root': {
    color: '#4a5568',
    fontWeight: 500,
    fontSize: isMobile ? '12px' : '14px',
    zIndex: 1,
    '&.Mui-focused': {
      color: '#4caf50',
    },
    '&.Mui-disabled': {
      color: '#64748b',
    },
  },
  '& .MuiSelect-select.Mui-disabled': {
    WebkitTextFillColor: '#475569',
    cursor: 'not-allowed',
  },
  '& .MuiOutlinedInput-notchedOutline': {
    border: '2px solid #e8f5e8',
    borderRadius: isMobile ? '8px' : '12px',
    transition: 'all 0.3s ease',
  },
  '& .MuiSelect-select': {
    paddingRight: '48px !important',
    fontSize: isMobile ? '14px' : '16px',
    display: 'flex',
    alignItems: 'center',
    height: '100% !important',
    paddingTop: '0 !important',
    paddingBottom: '0 !important',
  },
}));

const StyledButton = styled(Button)(({ theme, isMobile }) => ({
  borderRadius: isMobile ? '8px' : '12px',
  padding: isMobile ? '8px 16px' : '12px 24px',
  fontWeight: 600,
  textTransform: 'none',
  fontSize: isMobile ? '14px' : '1rem',
  boxShadow: '0 4px 12px rgba(76, 175, 80, 0.3)',
  transition: 'all 0.3s ease',
  '&:hover': {
    transform: 'translateY(-2px)',
    boxShadow: '0 6px 20px rgba(76, 175, 80, 0.4)',
  },
}));

/** Equal two-column form layout (no MUI Grid). */
const FormStack = styled('div')(({ isMobile }) => ({
  display: 'grid',
  gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) minmax(0, 1fr)',
  columnGap: 20,
  rowGap: 20,
  width: '100%',
  alignItems: 'start',
  boxSizing: 'border-box',
  '& > .form-full, & > .pricing-full': {
    gridColumn: '1 / -1',
    minWidth: 0,
  },
  '& .MuiFormControl-root, & .MuiTextField-root, & .MuiAutocomplete-root': {
    width: '100% !important',
    maxWidth: '100%',
    minWidth: 0,
  },
  '& .MuiFormHelperText-root': {
    marginLeft: 0,
    marginRight: 0,
  },
}));

const FormSizeUnitRow = styled('div')(({ isMobile }) => ({
  display: 'grid',
  gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) 120px',
  columnGap: 16,
  rowGap: 12,
  width: '100%',
  alignItems: 'start',
  '& .MuiFormControl-root, & .MuiTextField-root': {
    width: '100% !important',
    maxWidth: '100%',
    minWidth: 0,
  },
}));

const FormSideNote = styled('div')(({ isMobile }) => ({
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'center',
  alignItems: 'flex-start',
  gap: 4,
  minHeight: isMobile ? 48 : 56,
  paddingTop: isMobile ? 0 : 2,
  boxSizing: 'border-box',
}));

const FormChoiceRow = styled(RadioGroup)(({ isMobile, columns }) => ({
  display: 'grid',
  gridTemplateColumns: isMobile
    ? 'minmax(0, 1fr)'
    : `repeat(${columns || 3}, minmax(0, 1fr))`,
  gap: 12,
  width: '100%',
  '&.MuiFormGroup-root': {
    flexWrap: 'nowrap',
  },
  '& .MuiFormControlLabel-root': {
    margin: 0,
    width: '100%',
    boxSizing: 'border-box',
    padding: isMobile ? '10px 12px' : '10px 14px',
    borderRadius: 12,
    border: '2px solid #e2e8f0',
    backgroundColor: '#f8fafc',
    transition: 'all 0.2s ease',
    justifyContent: 'flex-start',
    minHeight: isMobile ? 44 : 48,
    '& .MuiTypography-root': {
      fontWeight: 500,
      fontSize: isMobile ? '0.875rem' : '0.95rem',
      lineHeight: 1.25,
    },
  },
}));

const HarvestDateRow = styled('div')(({ isMobile }) => ({
  display: 'grid',
  gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) minmax(0, 1fr) auto',
  columnGap: 12,
  rowGap: 12,
  width: '100%',
  alignItems: 'center',
  padding: isMobile ? 0 : 12,
  border: isMobile ? 'none' : '1px solid #e2e8f0',
  borderRadius: isMobile ? 0 : 8,
  boxSizing: 'border-box',
  marginBottom: 12,
  '& .MuiFormControl-root, & .MuiTextField-root': {
    width: '100% !important',
    maxWidth: '100%',
    minWidth: 0,
  },
}));

const ShippingPlaceRow = styled('div')(({ isMobile }) => ({
  display: 'grid',
  gridTemplateColumns: isMobile
    ? 'minmax(0, 1fr)'
    : 'minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) auto',
  columnGap: 12,
  rowGap: 12,
  width: '100%',
  alignItems: 'start',
  marginBottom: 12,
  boxSizing: 'border-box',
  '& .MuiAutocomplete-root, & .MuiFormControl-root, & .MuiTextField-root': {
    width: '100% !important',
    maxWidth: '100%',
    minWidth: 0,
  },
}));

const DeliveryTierRow = styled('div')(({ isMobile }) => ({
  display: 'grid',
  gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) minmax(0, 1fr) auto',
  columnGap: 12,
  rowGap: 8,
  width: '100%',
  alignItems: 'center',
  marginBottom: 8,
  '& .MuiFormControl-root, & .MuiTextField-root': {
    width: '100% !important',
    maxWidth: '100%',
    minWidth: 0,
  },
}));

/** @deprecated alias — Pricing section uses FormStack */
const PricingStack = FormStack;
const PricingProdUnitRow = FormSizeUnitRow;
const PricingSideNote = FormSideNote;

const SectionTitle = styled(Typography)(({ theme }) => ({
  fontWeight: 600,
  color: '#2d3748',
  marginBottom: '16px',
  fontSize: '1.25rem',
  borderBottom: '2px solid #e8f5e8',
  paddingBottom: '8px',
}));

const FormSection = styled(Paper)(({ theme }) => ({
  padding: '24px',
  marginBottom: '24px',
  borderRadius: '16px',
  backgroundColor: '#ffffff',
  boxShadow: '0 4px 20px rgba(0, 0, 0, 0.05)',
  border: '1px solid #e8f5e8',
  width: '100%',
  boxSizing: 'border-box',
  '@media (max-width: 768px)': {
    padding: '16px',
    marginBottom: '16px',
    borderRadius: '12px',
  },
}));

const StyledDialogActions = styled(DialogActions)(({ theme, isMobile }) => ({
  padding: isMobile ? '16px 20px' : '24px 32px',
  backgroundColor: '#ffffff',
  borderTop: '1px solid #e8f5e8',
  borderRadius: isMobile ? '0 0 12px 12px' : '0 0 20px 20px',
  gap: isMobile ? '8px' : '12px',
  flexDirection: isMobile ? 'column' : 'row',
  '& .MuiButton-root': {
    width: isMobile ? '100%' : 'auto',
  }
}));

/** Wrapper + descendant styles when commercial fields are read-only (pending orders). */
const lockedCommercialWrapSx = {
  position: 'relative',
  borderRadius: 2,
  border: '1px dashed #94a3b8',
  bgcolor: 'rgba(15, 23, 42, 0.045)',
  p: 1.5,
  mb: 2,
  '& .MuiOutlinedInput-root.Mui-disabled': {
    backgroundColor: '#e2e8f0 !important',
  },
  '& .MuiInputBase-input.Mui-disabled': {
    WebkitTextFillColor: '#475569',
  },
  '& .MuiInputLabel-root.Mui-disabled': {
    color: '#64748b',
  },
  '& .MuiOutlinedInput-root.Mui-disabled .MuiOutlinedInput-notchedOutline': {
    borderColor: '#94a3b8 !important',
  },
  '& .MuiSelect-icon.Mui-disabled': {
    color: '#94a3b8',
  },
  '& .MuiIconButton-root.Mui-disabled': {
    opacity: 0.4,
  },
  '& .MuiRadio-root.Mui-disabled': {
    color: '#94a3b8',
  },
  '& .MuiFormControlLabel-label.Mui-disabled': {
    color: '#64748b',
  },
  '& .MuiFormControlLabel-root.Mui-disabled': {
    opacity: 0.85,
  },
  '& .MuiButton-root.Mui-disabled': {
    borderColor: '#cbd5e1',
    color: '#94a3b8',
  },
};

// Farm icons mapping
const farmIcons = [
  { value: 'agriculture', label: 'Agriculture', icon: <Agriculture sx={{ color: '#8bc34a' }} /> },
  { value: 'grass', label: 'Grass Field', icon: <Grass sx={{ color: '#4caf50' }} /> },
  { value: 'eco', label: 'Eco Farm', icon: <Nature sx={{ color: '#2e7d32' }} /> },
  { value: 'flower', label: 'Flower Farm', icon: <LocalFlorist sx={{ color: '#e91e63' }} /> },
  { value: 'park', label: 'Park Farm', icon: <Park sx={{ color: '#388e3c' }} /> },
  { value: 'terrain', label: 'Terrain', icon: <Terrain sx={{ color: '#795548' }} /> },
  { value: 'nature', label: 'Nature Farm', icon: <Nature sx={{ color: '#689f38' }} /> },
  { value: 'yard', label: 'Yard', icon: <Yard sx={{ color: '#558b2f' }} /> }
];

// Helper to normalize area unit to select values
const normalizeAreaUnit = (unit) => {
  if (!unit) return 'sqm';
  const u = unit.toLowerCase().trim();
  if (u === 'sqm' || u === 'm²' || u === 'm2' || u === 'm^2') return 'sqm';
  if (u === 'acres' || u === 'acre') return 'acres';
  if (u === 'hectares' || u === 'hectare' || u === 'ha') return 'hectares';
  if (u === 'sqft' || u === 'sq ft' || u === 'sq. ft' || u === 'ft2' || u === 'ft²' || u === 'square feet' || u === 'square foot') {
    return 'sqft';
  }
  return 'sqm';
};

const formatFieldAreaUnitLabel = (unit) => {
  const u = normalizeAreaUnit(unit);
  if (u === 'sqm') return 'm²';
  if (u === 'sqft') return 'sq. ft';
  if (u === 'acres') return 'acres';
  if (u === 'hectares') return 'hectares';
  return unit || 'm²';
};

// Helper to format date for input fields (yyyy-MM-dd format)
const formatDateForInput = (dateStr) => {
  if (!dateStr) return '';
  return toHarvestYmd(dateStr) || '';
};

/** True if ymd string (yyyy-MM-dd) is strictly before local today. */
const isYmdBeforeLocalToday = (ymd) => {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return false;
  return ymd < getTodayYmdLocal();
};

const HarvestCalendarDay = ({ blockedDateSet, day, outsideCurrentMonth, disabled, sx, ...other }) => {
  const dayYmd = dayjs(day).format('YYYY-MM-DD');
  const isBlocked = !outsideCurrentMonth && blockedDateSet?.has(dayYmd);

  return (
    <PickersDay
      {...other}
      day={day}
      outsideCurrentMonth={outsideCurrentMonth}
      disabled={disabled || isBlocked}
      sx={[
        ...(Array.isArray(sx) ? sx : [sx]).filter(Boolean),
        isBlocked ? {
          position: 'relative',
          color: '#94a3b8',
          '&::before, &::after': {
            content: '""',
            position: 'absolute',
            top: '50%',
            left: '50%',
            width: 18,
            height: 1.5,
            borderRadius: 999,
            backgroundColor: '#ef4444',
            transformOrigin: 'center',
            pointerEvents: 'none',
          },
          '&::before': {
            transform: 'translate(-50%, -50%) rotate(45deg)',
          },
          '&::after': {
            transform: 'translate(-50%, -50%) rotate(-45deg)',
          },
        } : null,
      ]}
    />
  );
};

const CreateFieldForm = ({
  open,
  onClose,
  onSubmit,
  editMode = false,
  initialData = null,
  farmsList = [],
  fieldsList = [],
  restrictCommercialEdits = false,
  ordersList = [],
}) => {
  // Debug logging

  // Mobile detection hook
  const isMobile = useIsMobile();
  const { user } = useAuth();

  /** Parent may pass orders before they load; refresh when edit dialog opens so lock matches server. */
  const [fetchedOrdersForLock, setFetchedOrdersForLock] = useState([]);
  useEffect(() => {
    if (!open || !editMode || !user?.id) {
      setFetchedOrdersForLock([]);
      return undefined;
    }
    let cancelled = false;
    (async () => {
      try {
        const ordersRes = await orderService.getFarmerOrdersWithFields(user.id);
        const raw = ordersRes?.data;
        const ord = Array.isArray(raw) ? raw : (raw?.orders ?? raw?.data ?? []);
        if (!cancelled) setFetchedOrdersForLock(Array.isArray(ord) ? ord : []);
      } catch {
        if (!cancelled) setFetchedOrdersForLock([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, editMode, user?.id]);

  const ordersForCommercialLock = useMemo(
    () => [...normalizeOrdersArray(ordersList), ...normalizeOrdersArray(fetchedOrdersForLock)],
    [ordersList, fetchedOrdersForLock]
  );

  const editingFieldId = useMemo(
    () => (editMode ? getFieldIdForOrderMatching(initialData) : null),
    [editMode, initialData]
  );

  const blockingOrdersForField = useMemo(() => {
    if (!editMode || editingFieldId == null) return [];
    const fid = String(editingFieldId).trim();
    if (!fid) return [];
    return ordersForCommercialLock.filter((order) => {
      if (!orderStatusBlocksFieldOrFarmDelete(order?.status)) return false;
      const orderFieldId = order?.field_id ?? order?.fieldId ?? order?.field?.id ?? order?.field?._id;
      return orderFieldId != null && String(orderFieldId).trim() === fid;
    });
  }, [editMode, editingFieldId, ordersForCommercialLock]);

  const lockCommercial =
    Boolean(editMode && restrictCommercialEdits) ||
    Boolean(editMode && initialData && fieldHasOngoingPurchase(initialData, ordersForCommercialLock));
  const navigate = useNavigate();
  const minSelectableDate = getTodayYmdLocal();
  /** Avoid repeated GET /api/farms/:id when parent props churn re-runs the farm defaults effect. */
  const farmDetailCacheRef = useRef(new Map());

  const [formData, setFormData] = useState({
    selectedIcon: '',
    category: '',
    subcategory: '',
    productName: '',
    description: '',
    shortDescription: '',
    galleryImages: [],
    totalProduction: '',
    fieldSize: '',
    fieldSizeUnit: normalizeAreaUnit('sqm'),
    productionPerArea: '', // Calculated
    distributionPrice: '',
    retailPrice: '',
    suggestedPrice: '', // Calculated
    sellingPrice: '', // This is YOUR SHARECROP PRICE
    sellingAmount: '', // % of total harvest to list for sale (Excel FIELD SETUP)
    potentialIncome: '', // Calculated
    virtualProductionRate: '',
    virtualCostPerUnit: '', // Calculated from distributionPrice
    userAreaVirtualRentPrice: '', // Calculated from sellingPrice
    harvestDates: [emptyHarvestDateRow()],
    shippingOption: 'Both',
    estimatedDeliveryDays: '',
    deliveryCharges: [{ upto: '', amount: '' }],
    hasWebcam: false,
    webcamUrl: '',
    latitude: '',
    longitude: '',
    shippingScope: 'Global',
    farmId: '',
    available_for_rent: false,
    rent_price_per_month: '',
    rent_duration_monthly: false,
    rent_duration_quarterly: false,
    rent_duration_yearly: false,
    totalProductionUnit: 'kg',
  });

  const lockedHarvestDateSet = useMemo(() => {
    const out = new Set();
    blockingOrdersForField.forEach((order) => {
      const ymd = toHarvestYmd(order?.selected_harvest_date);
      if (ymd) out.add(ymd);
    });
    return out;
  }, [blockingOrdersForField]);

  const hasBlockingOrderWithoutHarvestDate = useMemo(
    () => blockingOrdersForField.some((order) => !toHarvestYmd(order?.selected_harvest_date)),
    [blockingOrdersForField]
  );

  const baseSellingPriceLocked = useMemo(() => {
    if (!editMode || !lockCommercial) return false;
    if (hasBlockingOrderWithoutHarvestDate) return true;
    return normalizeHarvestDateRowsForForm(formData.harvestDates).some((entry) => (
      entry.date &&
      lockedHarvestDateSet.has(entry.date) &&
      harvestDateUsesSharedPrice(entry)
    ));
  }, [editMode, lockCommercial, hasBlockingOrderWithoutHarvestDate, formData.harvestDates, lockedHarvestDateSet]);

  const [categoryData, setCategoryData] = useState(FIELD_CATEGORY_DATA);
  const [categoryRequestOpen, setCategoryRequestOpen] = useState(false);
  const [categoryRequestKind, setCategoryRequestKind] = useState('subcategory'); // 'category' | 'subcategory'
  const [categoryRequestTitle, setCategoryRequestTitle] = useState('');
  const [categoryRequestParent, setCategoryRequestParent] = useState('');
  const [categoryRequestBusy, setCategoryRequestBusy] = useState(false);
  const [categoryRequestMsg, setCategoryRequestMsg] = useState(null);
  const [locationAddress, setLocationAddress] = useState('');

  /** ISO2 codes for whole-country delivery; use with `shippingCityRows` for city-specific rules. */
  const [shippingCountryCodes, setShippingCountryCodes] = useState([]);
  const [shippingCityRows, setShippingCityRows] = useState([emptyShippingCityRow()]);
  /** When true, show the country/city list editor (or stay open while editing an existing list). */
  const [useSpecificDeliveryList, setUseSpecificDeliveryList] = useState(false);

  const shippingDestinationsDraft = useMemo(
    () => buildShippingDestinationsFromUi(shippingCountryCodes, shippingCityRows),
    [shippingCountryCodes, shippingCityRows]
  );

  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [galleryUploading, setGalleryUploading] = useState(false);
  const [locationPickerOpen, setLocationPickerOpen] = useState(false);
  const [openHarvestDateIndex, setOpenHarvestDateIndex] = useState(null);

  const fieldAreaUnit = normalizeAreaUnit(formData.fieldSizeUnit);
  const productionPerAreaSuffix = perAreaUnitSuffixWithFieldArea(formData.totalProductionUnit, fieldAreaUnit);

  // Pricing/production math uses the field size number in the unit selected above (sq. ft, m², etc.)
  useEffect(() => {
    const totalProd = parseFloat(formData.totalProduction) || 0;
    const rawSize = parseFloat(formData.fieldSize) || 0;
    
    const distPrice = parseFloat(formData.distributionPrice) || 0;
    const retPrice = parseFloat(formData.retailPrice) || 0;
    const scPrice = parseFloat(formData.sellingPrice) || 0;
    const amountToSell = derivedSellQuantityFromPercent(formData.totalProduction, formData.sellingAmount);

    const prodPerArea = rawSize > 0 ? (totalProd / rawSize) : 0;
    const suggested = (distPrice + retPrice) / 2;
    const distPricePerFieldUnit = distPrice * prodPerArea;
    const scPricePerFieldUnit = scPrice * prodPerArea;
    setFormData(prev => {
      const nextSuggested = suggested.toFixed(2);
      const nextSc = parseFloat(prev.sellingPrice) || 0;
      const nextScPerUnit = (nextSc * prodPerArea).toFixed(3);
      const nextPotential = (amountToSell * nextSc).toFixed(2);

      // Only update if values actually changed to avoid infinite loops
      if (
        prev.productionPerArea === prodPerArea.toFixed(3) &&
        prev.suggestedPrice === nextSuggested &&
        prev.virtualCostPerUnit === distPricePerFieldUnit.toFixed(3) &&
        prev.userAreaVirtualRentPrice === nextScPerUnit &&
        prev.potentialIncome === nextPotential
      ) {
        return prev;
      }

      return {
        ...prev,
        productionPerArea: prodPerArea.toFixed(3),
        suggestedPrice: nextSuggested,
        virtualCostPerUnit: distPricePerFieldUnit.toFixed(3),
        userAreaVirtualRentPrice: nextScPerUnit,
        potentialIncome: nextPotential,
      };
    });
  }, [formData.totalProduction, formData.totalProductionUnit, formData.fieldSize, formData.fieldSizeUnit, formData.distributionPrice, formData.retailPrice, formData.sellingPrice, formData.sellingAmount, lockCommercial]);

  useEffect(() => {
    if (!open) {
      farmDetailCacheRef.current.clear();
      setOpenHarvestDateIndex(null);
    }
  }, [open]);

  // Load non-harvest farm defaults when a farm is selected — harvest dates must be chosen manually in this form.
  useEffect(() => {
    const loadFarmDefaults = async () => {
      if (formData.farmId) {
        const farmIdStr = String(formData.farmId);
        let farm = farmsList.find(f => String(f.id || f._id) === farmIdStr);

        if (!farm) {
          farm = farmDetailCacheRef.current.get(farmIdStr);
        }
        if (!farm) {
          try {
            const response = await farmsService.getById(farmIdStr);
            if (response.data) {
              farm = response.data;
              farmDetailCacheRef.current.set(farmIdStr, farm);
            }
          } catch (err) {
            console.error('Error fetching farm details:', err);
          }
        }

        if (farm) {
          setFormData(prev => {
            const updates = {};
            
            // Auto-fill webcam from farm (only in create mode, if empty)
            if (!editMode && !prev.webcamUrl && farm.webcam_url) {
              updates.hasWebcam = true;
              updates.webcamUrl = farm.webcam_url || '';
            }
            
            // Auto-fill coordinates from farm (only in create mode, if empty)
            if (!editMode && !prev.latitude && !prev.longitude) {
              // Handle object format {lat, lng}
              if (farm.coordinates && typeof farm.coordinates === 'object' && !Array.isArray(farm.coordinates)) {
                if (farm.coordinates.lat != null && farm.coordinates.lng != null) {
                  updates.latitude = farm.coordinates.lat;
                  updates.longitude = farm.coordinates.lng;
                }
              }
              // Handle array format [lng, lat]
              else if (farm.coordinates && Array.isArray(farm.coordinates) && farm.coordinates.length >= 2) {
                updates.latitude = farm.coordinates[1];
                updates.longitude = farm.coordinates[0];
              }
              // Handle separate lat/lng fields
              else if (farm.latitude != null && farm.longitude != null) {
                updates.latitude = farm.latitude;
                updates.longitude = farm.longitude;
              }
            }
            
            // Auto-fill shipping scope from farm (only in create mode, if empty)
            if (!editMode && !prev.shippingScope && farm.shipping_scope) {
              updates.shippingScope = farm.shipping_scope;
            }
            
            // Auto-fill shipping option from farm (only in create mode, if empty)
            if (!editMode && !prev.shippingOption && farm.shipping_option) {
              updates.shippingOption = farm.shipping_option;
            }
            
            return Object.keys(updates).length > 0 ? { ...prev, ...updates } : prev;
          });

          // Auto-fill location address from farm (only in create mode, if empty)
          if (!editMode && !locationAddress && farm.location) {
            setLocationAddress(farm.location);
          }
        }
      }
    };

    loadFarmDefaults();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData.farmId, farmsList, editMode]);

  // State for license check and upload
  const [checkingLicense, setCheckingLicense] = useState(true);
  const [hasLicense, setHasLicense] = useState(false);
  const [uploadingLicense, setUploadingLicense] = useState(false);
  const [licenseFile, setLicenseFile] = useState(null);

  useEffect(() => {
    // Only verify if open
    if (open) {
      checkLicenseStatus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run when user or open changes
  }, [user, open]);

  const checkLicenseStatus = async () => {
    if (!user || !user.id || !open) return;

    // Determine status - aligned with AdminUsers logic
    // We check locally first, then API response data
    const status = user.approval_status || (user.is_active ? 'approved' : 'pending');

    // Only check documents if pending
    if (status === 'pending') {
      try {
        setCheckingLicense(true);
        // We can just rely on user.uploaded_documents if available from the new API
        // But for safety, let's fetch or check existing prop if passed
        if (user.uploaded_documents && user.uploaded_documents.length > 0) {
          setHasLicense(true);
          setCheckingLicense(false);
          return;
        }

        const response = await userDocumentsService.getUserDocuments(user.id);
        const docs = response.data || [];
        setHasLicense(docs.length > 0);
      } catch (error) {
        console.error('Error checking documents:', error);
        setHasLicense(false);
      } finally {
        setCheckingLicense(false);
      }
    } else {
      setCheckingLicense(false);
    }
  };

  const handleLicenseFileChange = (e) => {
    if (e.target.files[0]) {
      setLicenseFile(e.target.files[0]);
    }
  };

  const handleLicenseUpload = async () => {
    if (!licenseFile || !user) return;

    try {
      setUploadingLicense(true);
      const file = licenseFile;
      const fileExt = file.name.split('.').pop();
      const fileName = `${uuidv4()}-${file.name}`;
      const filePath = `documents/${fileName}`;

      const { error: uploadError } = await supabase.storage
        .from('user-documents')
        .upload(filePath, file);

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('user-documents')
        .getPublicUrl(filePath);

      await userDocumentsService.addDocument({
        user_id: user.id,
        file_name: file.name,
        file_url: publicUrl,
        file_type: fileExt
      });

      setHasLicense(true);
      setLicenseFile(null);
      // alert('License uploaded successfully! Please wait for admin approval.');
    } catch (error) {
      console.error('Error uploading license:', error);
      alert('Failed to upload license. Please try again.');
    } finally {
      setUploadingLicense(false);
    }
  };

  const handleErrorDirectToFarms = () => {
    onClose();
    navigate('/farmer/my-farms?action=add-farm');
  };

  // Helper function to get farm icon component
  const getFarmIcon = (farmIconValue) => {
    const iconData = farmIcons.find(icon => icon.value === farmIconValue);
    // Return default agriculture icon if no icon is found or farmIconValue is null/undefined
    return iconData ? iconData.icon : <Agriculture sx={{ color: '#8bc34a' }} />;
  };



  const reloadCategories = async () => {
    const categories = await fetchFieldCategoryData();
    setCategoryData(categories || FIELD_CATEGORY_DATA);
  };

  // Refresh whenever the dialog opens so newly approved requests appear without a full page reload
  useEffect(() => {
    if (!open) return;
    reloadCategories();
  }, [open]);

  // Show all available categories (static + approved custom)
  const availableCategories = Object.keys(categoryData || {});
  const categories = ['Select Category', ...availableCategories];

  const categoryRequestEmojiSuggestion = useMemo(
    () => resolveEmojiForTitle(categoryRequestTitle),
    [categoryRequestTitle]
  );

  const openCategoryRequestDialog = () => {
    setCategoryRequestMsg(null);
    setCategoryRequestTitle('');
    const selectedParent =
      formData.category && formData.category !== 'Select Category' ? formData.category : '';
    setCategoryRequestKind('subcategory');
    setCategoryRequestParent(selectedParent || Object.keys(categoryData || {})[0] || '');
    setCategoryRequestOpen(true);
  };

  const submitCategoryRequest = async () => {
    const title = categoryRequestTitle.trim().replace(/\s+/g, ' ');
    if (title.length < 2) {
      setCategoryRequestMsg({
        type: 'error',
        text:
          categoryRequestKind === 'subcategory'
            ? 'Enter a product type name (at least 2 characters).'
            : 'Enter a category title (at least 2 characters).',
      });
      return;
    }
    if (categoryRequestKind === 'subcategory' && !categoryRequestParent) {
      setCategoryRequestMsg({ type: 'error', text: 'Choose which category this product type belongs to.' });
      return;
    }
    setCategoryRequestBusy(true);
    setCategoryRequestMsg(null);
    try {
      await api.post('/api/category-requests', {
        request_type: categoryRequestKind,
        title,
        parent_category: categoryRequestKind === 'subcategory' ? categoryRequestParent : undefined,
        emoji: categoryRequestEmojiSuggestion?.emoji || undefined,
      });
      setCategoryRequestMsg({
        type: 'success',
        text:
          categoryRequestKind === 'subcategory'
            ? `Request sent for “${title}” under ${categoryRequestParent}. Once approved, it appears in that category.`
            : `Request sent for new category “${title}”. Once approved, it appears in the category list.`,
      });
      setCategoryRequestTitle('');
    } catch (err) {
      setCategoryRequestMsg({
        type: 'error',
        text: err.response?.data?.error || err.message || 'Could not submit request',
      });
    } finally {
      setCategoryRequestBusy(false);
    }
  };

  // Hydrate edit/create form when dialog opens or edited field id changes — not on every parent re-render
  // (parent `fields` refreshes used to replace initialData by reference and wipe in-progress edits).
  useEffect(() => {
    if (!open) return;
    if (initialData && editMode) {
      setFormData(prev => ({
        ...prev,
        ...initialData,
        selectedIcon: initialData.icon ? initialData.icon.split('/').pop() : (initialData.image ? initialData.image.split('/').pop() : ''),
      }));
      setFormData(prev => ({
        ...prev,
        productName: initialData.name || '',
        description: initialData.description || '',
        shortDescription: initialData.short_description || initialData.shortDescription || '',
        galleryImages: Array.isArray(initialData.gallery_images) ? [...initialData.gallery_images] : (Array.isArray(initialData.galleryImages) ? [...initialData.galleryImages] : []),
        // Ensure category matches a parent category, if not use subcategory logic or fallback
        category: initialData.category || '',
        subcategory: initialData.subcategory || '',
        fieldSize: initialData.field_size || initialData.fieldSize || initialData.area_m2 || '',
        fieldSizeUnit: normalizeAreaUnit(initialData.field_size_unit || initialData.fieldSizeUnit || initialData.unit || 'sqm'),
        productionRate: initialData.production_rate || initialData.productionRate || '',
        productionRateUnit: initialData.production_rate_unit || initialData.productionRateUnit || 'Kg',
        sellingAmount: initialData.sellingAmount ?? inferQuantitySellPercentFromField(initialData),
        sellingPrice: initialData.price || '',
        totalProduction: initialData.total_production || initialData.totalProduction || '',
        distributionPrice: initialData.distribution_price || initialData.distributionPrice || '',
        farmId: initialData.farm_id || initialData.farmId || '',
        latitude: initialData.coordinates?.[1] || initialData.latitude || '',
        longitude: initialData.coordinates?.[0] || initialData.longitude || '',
        hasWebcam: initialData.has_webcam || !!initialData.webcam_url,
        webcamUrl: initialData.webcam_url || initialData.webcamUrl || '',
        harvestDates: normalizeHarvestDateRowsForForm(
          Array.isArray(initialData.harvest_dates) ? initialData.harvest_dates : initialData.harvestDates
        ),
        shippingOption: initialData.shipping_option || 'Standard Delivery',
        deliveryCharges: Array.isArray(initialData.delivery_charges) ? initialData.delivery_charges :
          Array.isArray(initialData.deliveryCharges) ? initialData.deliveryCharges :
            [{ upto: '', amount: '' }],
        estimatedDeliveryDays:
          initialData.estimated_delivery_days != null && initialData.estimated_delivery_days !== ''
            ? String(initialData.estimated_delivery_days)
            : initialData.estimatedDeliveryDays != null && initialData.estimatedDeliveryDays !== ''
              ? String(initialData.estimatedDeliveryDays)
              : '',
        shippingScope: initialData.shipping_scope || 'Global',
        price_per_m2: initialData.price_per_m2 || initialData.pricePerM2 || 0,
        available_for_buy: initialData.available_for_buy ?? true,
        available_for_rent: Boolean(initialData.available_for_rent),
        rent_price_per_month: initialData.rent_price_per_month ?? '',
        rent_duration_monthly: Boolean(initialData.rent_duration_monthly),
        rent_duration_quarterly: Boolean(initialData.rent_duration_quarterly),
        rent_duration_yearly: Boolean(initialData.rent_duration_yearly),
        totalProductionUnit: normalizeTotalProductionUnit(
          initialData.total_production_unit || initialData.totalProductionUnit
        ),
      }));

      // Special fix for the "Watermelon" in category warning:
      // If the incoming category doesn't match a main category but is a valid subcategory,
      // we need to set the parent category correctly.
      const categoriesLookup = {
        'Fruits': ['All Fruits', 'Apple', 'Banana', 'Berries', 'Citrus', 'Grapes', 'Mango', 'Melon', 'Peach', 'Pear', 'Stone Fruit', 'Tropical Fruit', 'Watermelon', 'Green Apple', 'Red Apple', 'Green Grapes', 'Red Grapes', 'Purple Grapes', 'Strawberry', 'Tangerine', 'Avocados'],
        'Vegetables': ['All Vegetables', 'Beans', 'Cabbage', 'Carrot', 'Corn', 'Cucumber', 'Leafy Greens', 'Onion', 'Potato', 'Tomato', 'Root Vegetables', 'Eggplant', 'Lemon', 'Broccoli', 'Capsicum', 'Green Capsicum', 'Red Capsicum', 'Onions', 'Yellow Onions', 'Red Onions', 'Potatoes', 'Salad Greens'],
      };

      setFormData(prev => {
        let correctedCategory = prev.category;
        let correctedSubcategory = prev.subcategory;

        // If category is actually a subcategory (like "Watermelon"), fix it
        for (const [parent, children] of Object.entries(categoriesLookup)) {
          if (children.includes(prev.category)) {
            correctedCategory = parent;
            correctedSubcategory = prev.category;
            break;
          }
        }

        if (correctedCategory !== prev.category || correctedSubcategory !== prev.subcategory) {
          return {
            ...prev,
            category: correctedCategory,
            subcategory: correctedSubcategory
          };
        }
        return prev;
      });
      // Set location address if coordinates exist
      if (initialData.latitude && initialData.longitude) {
        setLocationAddress(initialData.location || `${initialData.latitude}, ${initialData.longitude}`);
      }

      const sd = normalizeShippingDestinations(
        initialData.shipping_destinations ?? initialData.shippingDestinations
      );
      const countryCodes = [];
      const seenCode = new Set();
      for (const item of sd) {
        if (item.type === 'country' && item.countryCode && !seenCode.has(item.countryCode)) {
          seenCode.add(item.countryCode);
          countryCodes.push(item.countryCode);
        }
      }
      const cityRows = sd
        .filter(
          (item) =>
            (item.type === 'city' && item.countryCode && item.city)
            || (item.type === 'region' && item.countryCode && (item.region || item.regionCode))
        )
        .map((item) => ({
          countryCode: item.countryCode,
          city: item.type === 'city' ? item.city : '',
          region: item.region || '',
          regionCode: item.regionCode || '',
          mapboxId: item.type === 'city' ? (item.mapboxId || '') : '',
          label:
            item.label
            || (item.type === 'region'
              ? (item.region || item.regionCode || '')
              : (item.region ? `${item.city}, ${item.region}` : item.city)),
          center: item.type === 'city' ? (item.center || null) : null,
        }));
      setShippingCountryCodes(countryCodes);
      setShippingCityRows(cityRows.length > 0 ? cityRows : [emptyShippingCityRow()]);
      setUseSpecificDeliveryList(sd.length > 0);
    } else if (!editMode) {
      setFormData({
        selectedIcon: '',
        category: '',
        productName: '',
        description: '',
        fieldSize: '',
        fieldSizeUnit: 'sqm',
        totalProduction: '',
        totalProductionUnit: 'kg',
        productionRate: '',
        productionRateUnit: 'Kg',
        sellingAmount: '',
        sellingPrice: '',
        retailPrice: '',
        virtualProductionRate: '',
        virtualCostPerUnit: '',
        userAreaVirtualRentPrice: '',
        harvestDates: [emptyHarvestDateRow()],
        shippingOption: 'Both',
        estimatedDeliveryDays: '',
        deliveryCharges: [{ upto: '', amount: '' }],
        hasWebcam: false,
        webcamUrl: '',
        latitude: '',
        longitude: '',
        shippingScope: '',
        farmId: ''
      });
      // Reset location address for new forms
      setLocationAddress('');
      setShippingCountryCodes([]);
      setShippingCityRows([emptyShippingCityRow()]);
      setUseSpecificDeliveryList(false);
    }
    /* Intentionally omit full `initialData` from deps: parent often passes a new object reference when
     * `fields` refreshes, which would re-run this effect and wipe in-progress edits while the dialog stays open. */
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-hydrate when open, editMode, or edited record id/_id changes
  }, [open, editMode, initialData?.id, initialData?._id]);

  // Quick apply recommended delivery rates
  const applyRecommendedRates = () => {
    if (editMode && lockCommercial) return;
    setFormData(prev => ({
      ...prev,
      deliveryCharges: [
        { upto: '12', amount: '15.00' },
        { upto: '36', amount: '25.00' },
        { upto: '1000', amount: '35.00' }
      ]
    }));
  };

  const isHarvestRowLocked = useCallback((index, harvestDatesArg = formData.harvestDates) => {
    if (!editMode || !lockCommercial) return false;
    const row = normalizeHarvestDateEntry((harvestDatesArg || [])[index]);
    return Boolean(row.date && lockedHarvestDateSet.has(row.date));
  }, [editMode, formData.harvestDates, lockCommercial, lockedHarvestDateSet]);

  const handleInputChange = (field, value) => {
    if (editMode && lockCommercial && !ALLOWED_FIELD_EDITS_WHEN_COMMERCIAL_LOCKED.has(field)) {
      if (!(field === 'sellingPrice' && !baseSellingPriceLocked)) return;
    }
    let processedValue = value;
    if (NON_NEGATIVE_NUMERIC_FIELDS.has(field)) {
      processedValue = clampNonNegativeNumericInput(processedValue);
    }

    if (field === 'sellingAmount' && processedValue !== '' && processedValue != null) {
      const n = parseFloat(processedValue);
      if (!Number.isNaN(n) && n > 100) processedValue = '100';
    }

    if (field === 'estimatedDeliveryDays') {
      const digits = String(processedValue ?? '').replace(/\D/g, '');
      if (digits === '') {
        processedValue = '';
      } else {
        const n = Math.min(366, parseInt(digits, 10));
        processedValue = Number.isNaN(n) ? '' : String(n);
      }
    }

    setFormData(prev => ({
      ...prev,
      [field]: processedValue
    }));

    // When category changes, reset subcategory safely
    if (field === 'category') {
      setFormData(prev => ({
        ...prev,
        subcategory: ''  // Reset to empty string, not undefined
      }));
    }

    if (errors[field]) {
      setErrors(prev => ({
        ...prev,
        [field]: ''
      }));
    }
  };

  // Handle harvest date changes
  const handleHarvestDateChange = (index, field, value) => {
    if (isHarvestRowLocked(index)) return;
    if (field === 'date' && value) {
      const normalizedDate = formatDateForInput(value);
      if (normalizedDate && isYmdBeforeLocalToday(normalizedDate)) {
        setErrors(prev => ({
          ...prev,
          harvestDates: `Date cannot be in the past (minimum ${minSelectableDate})`
        }));
        return;
      }
      const duplicateIndex = (formData.harvestDates || []).findIndex((date, i) => (
        i !== index && formatDateForInput(date?.date) === normalizedDate
      ));
      if (normalizedDate && duplicateIndex !== -1) {
        setErrors(prev => ({
          ...prev,
          harvestDates: `Harvest date ${duplicateIndex + 1} is already selected. Choose a different date.`
        }));
        return;
      }
      value = normalizedDate;
    }
    if (field === 'sellingPrice') {
      value = clampNonNegativeNumericInput(value);
    }
    if (field === 'keepSamePrice') {
      value = value === true || value === 'true';
    }
    if (field === 'date' && value && isYmdBeforeLocalToday(value)) {
      setErrors(prev => ({
        ...prev,
        harvestDates: `Date cannot be in the past (minimum ${minSelectableDate})`
      }));
      return;
    }
    setFormData(prev => ({
      ...prev,
      harvestDates: normalizeHarvestDateRowsForForm(prev.harvestDates).map((date, i) => {
        if (i !== index) return date;
        const nextEntry = { ...date, [field]: value };
        if (field === 'keepSamePrice' && value === true) {
          nextEntry.sellingPrice = '';
        }
        return normalizeHarvestDateEntry(nextEntry);
      })
    }));

    if (field === 'sellingPrice' || field === 'keepSamePrice') {
      setErrors(prev => ({
        ...prev,
        harvestDatePrices: ''
      }));
    }
    if (field === 'date' && errors.harvestDatePrices) {
      setErrors(prev => ({
        ...prev,
        harvestDatePrices: ''
      }));
    }

    if (errors.harvestDates) {
      setErrors(prev => ({
        ...prev,
        harvestDates: ''
      }));
    }
  };

  // Add new harvest date
  const addHarvestDate = () => {
    setFormData(prev => ({
      ...prev,
      harvestDates: [...normalizeHarvestDateRowsForForm(prev.harvestDates), emptyHarvestDateRow()]
    }));
    if (errors.harvestDatePrices) {
      setErrors(prev => ({
        ...prev,
        harvestDatePrices: ''
      }));
    }
  };

  // Remove harvest date
  const removeHarvestDate = (index) => {
    if (isHarvestRowLocked(index)) return;
    const currentHarvestDates = normalizeHarvestDateRowsForForm(formData.harvestDates);
    if (currentHarvestDates.length > 1) {
      if (openHarvestDateIndex === index) {
        setOpenHarvestDateIndex(null);
      } else if (openHarvestDateIndex > index) {
        setOpenHarvestDateIndex(prev => prev - 1);
      }
      setFormData(prev => ({
        ...prev,
        harvestDates: normalizeHarvestDateRowsForForm(prev.harvestDates).filter((_, i) => i !== index)
      }));
      if (errors.harvestDatePrices) {
        setErrors(prev => ({
          ...prev,
          harvestDatePrices: ''
        }));
      }
    }
  };

  const subcategoryVariantGroup = getVariantGroup(formData.subcategory);
  const hasConcreteSubcategory =
    Boolean(formData.subcategory) &&
    (!subcategoryVariantGroup ||
      isValidVariantValue(subcategoryVariantGroup.key, formData.subcategory));

  /** Preview: Supabase URL from admin, or grey placeholder until you upload that subcategory. */
  const subcategoryProductImageSrc = hasConcreteSubcategory
    ? getProductIcon(formData.subcategory)
    : '';
  const subcategoryImageForApi = hasConcreteSubcategory
    ? getProductImageUrlForStorage(formData.subcategory)
    : '';

  const addDeliveryCharge = () => {
    if (editMode && lockCommercial) return;
    setFormData(prev => ({
      ...prev,
      deliveryCharges: [...(prev.deliveryCharges || []), { upto: '', amount: '' }]
    }));
  };

  const removeDeliveryCharge = (index) => {
    if (editMode && lockCommercial) return;
    setFormData(prev => ({
      ...prev,
      deliveryCharges: (prev.deliveryCharges || []).filter((_, i) => i !== index)
    }));
  };

  const updateDeliveryCharge = (index, field, value) => {
    if (editMode && lockCommercial) return;
    setFormData(prev => {
      const updatedCharges = (prev.deliveryCharges || []).map((charge, i) => {
        if (i === index) {
          const rawVal = field === 'upto' || field === 'amount' ? clampNonNegativeNumericInput(value) : value;
          const newCharge = { ...charge, [field]: rawVal };
          // Auto-fill amount based on upto value
          if (field === 'upto') {
            const num = parseFloat(rawVal);
            if (!isNaN(num)) {
              if (num <= 12) newCharge.amount = '15.00';
              else if (num <= 36) newCharge.amount = '25.00';
              else if (num >= 37) newCharge.amount = '35.00'; // Recommended base
            }
          }
          return newCharge;
        }
        return charge;
      });
      return { ...prev, deliveryCharges: updatedCharges };
    });
  };

  // Handle location selection from LocationPicker
  const handleLocationSelect = (locationData) => {
    if (editMode && lockCommercial) return;
    // LocationPicker returns { coordinates: [lng, lat], address: string }
    const [lng, lat] = locationData.coordinates;
    setFormData(prev => ({
      ...prev,
      latitude: lat?.toString() || '',
      longitude: lng?.toString() || ''
    }));
    // Store the address for display in the location field
    setLocationAddress(locationData.address || `${lat}, ${lng}`);
    setLocationPickerOpen(false);
  };

  const validateForm = () => {
    const newErrors = {};
    const validateHarvestDatePricing = () => {
      const harvestDatesArray = normalizeHarvestDateRowsForForm(formData.harvestDates);
      const hasValidHarvestDate = harvestDatesArray.some(date => date.date && date.date.trim() !== '');
      if (!hasValidHarvestDate) {
        newErrors.harvestDates = 'At least one harvest date is required';
      } else {
        const todayYmd = getTodayYmdLocal();
        const seenHarvestDates = new Map();
        for (let i = 0; i < harvestDatesArray.length; i += 1) {
          const row = normalizeHarvestDateEntry(harvestDatesArray[i]);
          if (!row.date) continue;
          if (isYmdBeforeLocalToday(row.date)) {
            newErrors.harvestDates = `Harvest date ${i + 1} cannot be in the past (use today (${todayYmd}) or a future date)`;
            break;
          }
          if (seenHarvestDates.has(row.date)) {
            newErrors.harvestDates = `Harvest date ${i + 1} duplicates harvest date ${seenHarvestDates.get(row.date) + 1}. Choose different dates.`;
            break;
          }
          seenHarvestDates.set(row.date, i);
          if (row.keepSamePrice === false) {
            if (!row.sellingPrice || String(row.sellingPrice).trim() === '') {
              newErrors.harvestDatePrices = `Enter an app selling price for harvest date ${i + 1}, or choose "Yes" to keep the same price.`;
              break;
            }
            if ((parseFloat(row.sellingPrice) || 0) < 0) {
              newErrors.harvestDatePrices = `Harvest date ${i + 1} app selling price cannot be negative.`;
              break;
            }
          }
        }
      }
    };

    if (lockCommercial) {
      if (!formData.productName.trim()) newErrors.productName = 'Product name is required';
      if (!formData.description.trim()) newErrors.description = 'Description is required';
      if (!baseSellingPriceLocked) {
        if (!formData.sellingPrice) newErrors.sellingPrice = 'Your sharecrop price is required';
        else if (parseFloat(formData.sellingPrice) < 0) newErrors.sellingPrice = 'Cannot be negative';
      }
      validateHarvestDatePricing();
      setErrors(newErrors);
      return Object.keys(newErrors).length === 0;
    }

    if (!formData.productName.trim()) newErrors.productName = 'Product name is required';
    if (!formData.category || formData.category === 'Select Category') newErrors.category = 'Category is required';
    if (!formData.subcategory || formData.subcategory === 'Select Sub Category') {
      newErrors.subcategory = 'Sub category is required';
    } else {
      const variantGroup = getVariantGroup(formData.subcategory);
      const selectVal = getSubcategorySelectValue(formData.subcategory);
      if (
        variantGroup &&
        (!isValidVariantValue(selectVal, formData.subcategory) || formData.subcategory === selectVal)
      ) {
        newErrors.subcategory = `Choose a ${variantGroup.prompt.toLowerCase()}`;
      }
    }
    if (!formData.description.trim()) newErrors.description = 'Description is required';
    if (!formData.fieldSize) {
      newErrors.fieldSize = 'Field size is required';
    } else if (parseFloat(formData.fieldSize) <= 0) {
      newErrors.fieldSize = 'Field size must be a positive number';
    }

    if (!formData.totalProduction) newErrors.totalProduction = 'Total production is required';
    else if (parseFloat(formData.totalProduction) <= 0) newErrors.totalProduction = 'Total production must be greater than zero';
    if (!formData.distributionPrice) newErrors.distributionPrice = 'Distribution price is required';
    else if (parseFloat(formData.distributionPrice) < 0) newErrors.distributionPrice = 'Cannot be negative';
    const sellPct = parseFloat(formData.sellingAmount);
    if (!formData.sellingAmount || String(formData.sellingAmount).trim() === '') {
      newErrors.sellingAmount = 'Percentage of harvest to sell is required';
    } else if (Number.isNaN(sellPct) || sellPct <= 0) {
      newErrors.sellingAmount = 'Enter a percentage greater than 0';
    } else if (sellPct > 100) {
      newErrors.sellingAmount = 'Percentage cannot exceed 100%';
    }
    if (!formData.sellingPrice) newErrors.sellingPrice = 'Your sharecrop price is required';
    else if (parseFloat(formData.sellingPrice) < 0) newErrors.sellingPrice = 'Cannot be negative';
    if (!formData.retailPrice) newErrors.retailPrice = 'Retail price is required';
    else if (parseFloat(formData.retailPrice) < 0) newErrors.retailPrice = 'Cannot be negative';

    // Validate harvest dates
    validateHarvestDatePricing();

    if (formData.estimatedDeliveryDays != null && String(formData.estimatedDeliveryDays).trim() !== '') {
      const n = parseInt(String(formData.estimatedDeliveryDays).trim(), 10);
      if (Number.isNaN(n) || n < 1) {
        newErrors.estimatedDeliveryDays = 'Enter a whole number of days (1 or more)';
      } else if (n > 366) {
        newErrors.estimatedDeliveryDays = 'Use at most 366 days';
      }
    }

    if (formData.hasWebcam && (!formData.webcamUrl || !formData.webcamUrl.trim())) {
      newErrors.webcamUrl = 'Webcam URL is required when webcam is enabled';
    }
    if (!formData.latitude) newErrors.latitude = 'Latitude is required';
    if (!formData.longitude) newErrors.longitude = 'Longitude is required';
    if (!formData.farmId) newErrors.farmId = 'Please select a farm for this field';
    if (formData.available_for_rent) {
      if (!formData.rent_price_per_month || String(formData.rent_price_per_month).trim() === '' || isNaN(parseFloat(formData.rent_price_per_month))) {
        newErrors.rent_price_per_month = 'Rent price per month is required when available for rent';
      } else if (parseFloat(formData.rent_price_per_month) < 0) {
        newErrors.rent_price_per_month = 'Rent price cannot be negative';
      }
      if (!formData.rent_duration_monthly && !formData.rent_duration_quarterly && !formData.rent_duration_yearly) {
        newErrors.rent_duration = 'Select at least one rent duration (Monthly, Quarterly, or Yearly)';
      }
    }

    const rows = shippingCityRows || [];
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      const cc = (r?.countryCode || '').toString().trim();
      const ct = (r?.city || '').toString().trim();
      const hasRegion = Boolean((r?.regionCode || '').toString().trim() || (r?.region || '').toString().trim());
      const hasPlace = Boolean(r?.mapboxId || (r?.label && ct));
      if (!cc && !ct && !hasRegion) continue;
      if (!cc && (ct || hasRegion)) {
        newErrors.shippingCityRows = `Place rule ${i + 1}: select a country, or clear the row`;
        break;
      }
      if (cc && !ct && !hasRegion) {
        newErrors.shippingCityRows = `Place rule ${i + 1}: select state/province (city optional), or clear the row`;
        break;
      }
      if (cc === 'US' && ct && !hasRegion) {
        newErrors.shippingCityRows = `Place rule ${i + 1}: select state (e.g. Florida) before the city`;
        break;
      }
      if (cc && ct && !hasPlace) {
        newErrors.shippingCityRows = `Place rule ${i + 1}: pick the city from search suggestions (not typed manually)`;
        break;
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async () => {
    if (!validateForm()) return;

    setIsSubmitting(true);

    if (lockCommercial) {
      const submitData = {
        restrictedFieldUpdate: true,
        productName: formData.productName,
        name: formData.productName,
        description: formData.description,
        short_description: formData.shortDescription || '',
        shortDescription: formData.shortDescription || '',
        gallery_image_urls: (formData.galleryImages || []).filter(Boolean).slice(0, 5),
        galleryImages: (formData.galleryImages || []).filter(Boolean).slice(0, 5),
      };
      setTimeout(() => {
        onSubmit(submitData);
        setIsSubmitting(false);
        handleClose();
      }, 400);
      return;
    }

    // Get actual location using reverse geocoding, or use pre-filled location from farm
    let actualLocation = locationAddress || 'Unknown Location';
    try {
      if (formData.latitude && formData.longitude) {
        const { cachedReverseGeocode } = await import('../../utils/geocoding');
        actualLocation = await cachedReverseGeocode(
          parseFloat(formData.latitude),
          parseFloat(formData.longitude)
        );
      }
    } catch (error) {
      console.error('Failed to get location:', error);
      // Fallback to coordinates if reverse geocoding fails and no pre-filled location
      if (actualLocation === 'Unknown Location' && formData.latitude && formData.longitude) {
        actualLocation = `${parseFloat(formData.latitude).toFixed(4)}, ${parseFloat(formData.longitude).toFixed(4)}`;
      }
    }

    // Delivery charge tiers for backend JSON/JSONB columns (send as array, not string)
    const getDeliveryChargeValue = (deliveryCharges) => {
      if (!deliveryCharges || !Array.isArray(deliveryCharges) || deliveryCharges.length === 0) {
        return null;
      }
      // Filter out empty charges and format properly
      const validCharges = deliveryCharges
        .filter(c => c && c.amount && c.amount.trim() !== '')
        .map(c => ({
          upto: c.upto ? parseFloat(c.upto) : null,
          amount: parseFloat(c.amount) || 0
        }));
      return validCharges.length > 0 ? validCharges : null;
    };

    const trimmedDeliveryDays =
      formData.estimatedDeliveryDays != null ? String(formData.estimatedDeliveryDays).trim() : '';
    const parsedDeliveryDaysForApi =
      trimmedDeliveryDays === ''
        ? null
        : (() => {
            const n = parseInt(trimmedDeliveryDays, 10);
            return Number.isNaN(n) || n < 1 ? null : Math.min(n, 366);
          })();

    const shippingDestinationsForApi = buildShippingDestinationsFromUi(shippingCountryCodes, shippingCityRows);
    const shippingScopeForApi = deriveShippingScopeEnum(shippingDestinationsForApi, formData.shippingScope);

    const fieldSizeRaw = parseFloat(formData.fieldSize) || 0;
    const fieldUnit = normalizeAreaUnit(formData.fieldSizeUnit);
    const areaM2 = fieldSizeRaw > 0 ? toM2(fieldSizeRaw, fieldUnit) : null;
    const areaM2Rounded = areaM2 != null && Number.isFinite(areaM2) ? Number(areaM2.toFixed(4)) : null;

    const submitData = {
      productName: formData.productName,
      name: formData.productName, // Snake case for backend
      category: formData.category,
      subcategory: formData.subcategory,
      description: formData.description,
      short_description: formData.shortDescription || '',
      shortDescription: formData.shortDescription || '',
      gallery_image_urls: (formData.galleryImages || []).filter(Boolean).slice(0, 5),
      galleryImages: (formData.galleryImages || []).filter(Boolean).slice(0, 5),
      price: parseFloat(formData.sellingPrice),
      latitude: parseFloat(formData.latitude),
      longitude: parseFloat(formData.longitude),
      image: subcategoryImageForApi,
      icon: subcategoryImageForApi,
      fieldSize: formData.fieldSize,
      field_size: formData.fieldSize, // Snake case
      fieldSizeUnit: fieldUnit,
      field_size_unit: fieldUnit, // Snake case
      display_unit: formatFieldAreaUnitLabel(fieldUnit),
      area_m2: areaM2Rounded,
      total_area_m2: areaM2Rounded,
      available_area_m2: areaM2Rounded,
      productionRate: formData.productionPerArea,
      production_rate: formData.productionPerArea, // Calculated production per area
      productionRateUnit: productionPerAreaSuffix,
      production_rate_unit: productionPerAreaSuffix,
      totalProduction: formData.totalProduction,
      total_production: formData.totalProduction,
      totalProductionUnit: normalizeTotalProductionUnit(formData.totalProductionUnit),
      total_production_unit: normalizeTotalProductionUnit(formData.totalProductionUnit),
      distributionPrice: formData.distributionPrice,
      distribution_price: formData.distributionPrice,
      sellingAmount: formData.sellingAmount,
      quantitySellPercent: parseFloat(formData.sellingAmount) || 0,
      quantity_sell_percent: parseFloat(formData.sellingAmount) || 0,
      quantity: derivedSellQuantityFromPercent(formData.totalProduction, formData.sellingAmount),
      retailPrice: parseFloat(formData.retailPrice),
      virtualProductionRate: formData.productionPerArea,
      virtualCostPerUnit: formData.virtualCostPerUnit,
      potentialIncome: formData.potentialIncome,
      userVirtualRent: formData.userAreaVirtualRentPrice,
      harvestDates: serializeHarvestDateList(normalizeHarvestDateRowsForForm(formData.harvestDates)),
      harvest_dates: serializeHarvestDateList(normalizeHarvestDateRowsForForm(formData.harvestDates)), // Snake case
      shippingOption: formData.shippingOption,
      shipping_option: formData.shippingOption, // Snake case
      estimatedDeliveryDays: parsedDeliveryDaysForApi,
      estimated_delivery_days: parsedDeliveryDaysForApi,
      deliveryCharges: getDeliveryChargeValue(formData.deliveryCharges), // Convert to numeric value
      delivery_charges: getDeliveryChargeValue(formData.deliveryCharges), // Snake case
      hasWebcam: formData.hasWebcam,
      has_webcam: formData.hasWebcam, // Snake case
      webcam_url: formData.hasWebcam ? formData.webcamUrl : '',
      webcamUrl: formData.hasWebcam ? formData.webcamUrl : '',
      shippingScope: shippingScopeForApi,
      shipping_scope: shippingScopeForApi,
      shipping_destinations: shippingDestinationsForApi,
      shippingDestinations: shippingDestinationsForApi,
      farmId: formData.farmId,
      farm_id: formData.farmId, // Snake case
      // Add these default values for popup compatibility:
      coordinates: [parseFloat(formData.longitude), parseFloat(formData.latitude)],
      farmer_name: user?.name || '',
      location: actualLocation,
      available_area: areaM2Rounded,
      total_area: areaM2Rounded,
      unit: fieldUnit,
      weather: 'Sunny', // Default weather
      price_per_m2: pricePerM2FromFieldAreaPrice(formData.userAreaVirtualRentPrice, fieldUnit),
      shipping_pickup: formData.shippingOption !== 'Shipping',
      shipping_delivery: formData.shippingOption !== 'Pickup',
      harvest_date: (formData.harvestDates || []).length > 0 && formData.harvestDates[0].date ? formData.harvestDates[0].date : '15 Sep, 2025',
      isOwnField: true, // Mark as your own field for edit button
      is_own_field: true, // Snake case
      available_for_buy: true,
      available_for_rent: Boolean(formData.available_for_rent),
      rent_price_per_month: formData.available_for_rent && formData.rent_price_per_month ? parseFloat(formData.rent_price_per_month) : null,
      rent_duration_monthly: Boolean(formData.rent_duration_monthly),
      rent_duration_quarterly: Boolean(formData.rent_duration_quarterly),
      rent_duration_yearly: Boolean(formData.rent_duration_yearly)
    };

    setTimeout(() => {
      onSubmit(submitData);
      setIsSubmitting(false);
      handleClose();
    }, 1000);
  };


  const handleClose = (_, reason) => {
    if (reason === 'backdropClick' || reason === 'escapeKeyDown') {
      return;
    }

    setFormData({
      selectedIcon: '',
      category: '',
      subcategory: '',
      productName: '',
      description: '',
      shortDescription: '',
      galleryImages: [],
      totalProduction: '',
      fieldSize: '',
      fieldSizeUnit: 'sqm',
      productionPerArea: '',
      distributionPrice: '',
      retailPrice: '',
      suggestedPrice: '',
      sellingPrice: '',
      sellingAmount: '',
      potentialIncome: '',
      virtualProductionRate: '',
      virtualCostPerUnit: '',
      userAreaVirtualRentPrice: '',
      harvestDates: [emptyHarvestDateRow()],
      shippingOption: 'Both',
      estimatedDeliveryDays: '',
      deliveryCharges: [{ upto: '', amount: '' }],
      hasWebcam: false,
      webcamUrl: '',
      latitude: '',
      longitude: '',
      shippingScope: 'Global',
      farmId: '',
      available_for_buy: true,
      available_for_rent: false,
      rent_price_per_month: '',
      rent_duration_monthly: false,
      rent_duration_quarterly: false,
      rent_duration_yearly: false,
      totalProductionUnit: 'kg',
    });
    setShippingCountryCodes([]);
    setShippingCityRows([emptyShippingCityRow()]);
    setUseSpecificDeliveryList(false);
    setErrors({});
    setIsSubmitting(false);
    onClose();
  };

  const offersHomeDelivery = formData.shippingOption !== 'Pickup';
  const hasDestinationRules = shippingDestinationsDraft.length > 0;
  const showDestinationEditor = hasDestinationRules || useSpecificDeliveryList;
  const deliveryAreaIntro =
    !showDestinationEditor
      ? 'Choose one simple rule, or switch to a list if you ship to several countries or only certain cities.'
      : hasDestinationRules
        ? 'Checkout only allows addresses that match your list below.'
        : 'Use a simple rule, or name exact countries/cities. Until you add places to the list, the simple rule applies.';

  return (
    <StyledDialog
      open={open}
      onClose={handleClose}
      disableEscapeKeyDown
      maxWidth={isMobile ? false : "md"}
      fullWidth={!isMobile}
      isMobile={isMobile}
    >
      <StyledDialogTitle isMobile={isMobile}>
        {editMode ? (lockCommercial ? 'Edit listing (limited)' : 'Edit Field') : 'Create New Field'}
        <IconButton
          onClick={handleClose}
          sx={{
            position: 'absolute',
            right: isMobile ? 8 : 16,
            top: isMobile ? 8 : 16,
            color: 'white',
            '& .MuiSvgIcon-root': {
              fontSize: isMobile ? '18px' : '20px'
            }
          }}
        >
          <Close />
        </IconButton>
      </StyledDialogTitle>

      <StyledDialogContent
        isMobile={isMobile}
        onScroll={() => {
          if (openHarvestDateIndex !== null) {
            setOpenHarvestDateIndex(null);
          }
        }}
      >
        {/* Conditional Rendering Logic */}
        {(() => {
          const status = user?.approval_status || (user?.is_active ? 'approved' : 'pending');

          if (checkingLicense) {
            return (
              <Box sx={{ textAlign: 'center', py: 4 }}>
                <Typography color="textSecondary">Checking eligibility...</Typography>
              </Box>
            );
          }

          if (status === 'pending' && !hasLicense) {
            return (
              <Box sx={{ textAlign: 'center', py: 4 }}>
                <Typography variant="h4" sx={{ mb: 2, fontSize: '3rem' }}>⚠️</Typography>
                <Typography variant="h6" gutterBottom>Action Required</Typography>
                <Typography variant="body1" color="textSecondary" paragraph>
                  Please upload your farming license to be eligible for adding fields.
                </Typography>
                <Box sx={{ my: 3, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <Button
                    variant="outlined"
                    component="label"
                    sx={{ mb: 2 }}
                  >
                    Choose License File
                    <input
                      type="file"
                      hidden
                      onChange={handleLicenseFileChange}
                      accept=".pdf,.jpg,.jpeg,.png"
                    />
                  </Button>
                  {licenseFile && (
                    <Typography variant="body2" color="primary" sx={{ mb: 2 }}>
                      Selected: {licenseFile.name}
                    </Typography>
                  )}
                  <Button
                    variant="contained"
                    color="primary"
                    disabled={!licenseFile || uploadingLicense}
                    onClick={handleLicenseUpload}
                  >
                    {uploadingLicense ? 'Uploading...' : 'Upload License'}
                  </Button>
                </Box>
              </Box>
            );
          }

          if (status === 'pending' && hasLicense) {
            return (
              <Box sx={{ textAlign: 'center', py: 4 }}>
                <Typography variant="h4" sx={{ mb: 2, fontSize: '3rem' }}>ℹ️</Typography>
                <Typography variant="h6" gutterBottom>Verification Pending</Typography>
                <Typography variant="body1" color="textSecondary" paragraph>
                  Please wait for the approval from admin.
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  Your license has been uploaded and is under review.
                </Typography>
              </Box>
            );
          }

          if (status === 'approved' && (!farmsList || farmsList.length === 0)) {
            return (
              <Box sx={{ textAlign: 'center', py: 4 }}>
                <Typography variant="h4" sx={{ mb: 2, fontSize: '3rem' }}>🏠</Typography>
                <Typography variant="h6" gutterBottom>No Farms Found</Typography>
                <Typography variant="body1" color="textSecondary" paragraph>
                  You need to create a farm before you can add any fields.
                </Typography>
                <Button
                  variant="contained"
                  color="primary"
                  onClick={handleErrorDirectToFarms}
                  sx={{ mt: 2 }}
                >
                  Create My First Farm
                </Button>
              </Box>
            );
          }

          // Render normal form if approved and has farms
          return (
            <Box sx={{ width: '100%' }}>
              {lockCommercial && (
                <Alert severity="info" sx={{ mb: 2, borderRadius: 2 }}>
                  <AlertTitle sx={{ fontWeight: 700 }}>Purchases in progress</AlertTitle>
                  Buyers are linked to this field’s price, area, harvest dates, and location — including any
                  <strong> pending </strong>
                  order. You can still update the product name, descriptions, and gallery. Other fields stay read-only until every order is completed or cancelled and there is no committed area.
                </Alert>
              )}
              {/* Basic Information Section */}
              <FormSection>
                <SectionTitle sx={{ fontSize: isMobile ? '16px' : '1.5rem' }}>Basic Information</SectionTitle>
                <FormStack isMobile={isMobile}>
                  {lockCommercial ? (
                    <Typography
                      className="form-full"
                      variant="caption"
                      sx={{
                        color: '#475569',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                      }}
                    >
                      Farm &amp; crop type — read-only while orders are open
                    </Typography>
                  ) : null}

                  <StyledFormControl className="form-full" error={!!errors.farmId} isMobile={isMobile}>
                    {formData.farmId ? (
                      <InputLabel sx={{ fontWeight: 500 }} shrink>
                        Select Farm
                      </InputLabel>
                    ) : null}
                    <Select
                      value={formData.farmId ?? ''}
                      onChange={(e) => handleInputChange('farmId', e.target.value)}
                      label={formData.farmId ? 'Select Farm' : undefined}
                      disabled={lockCommercial}
                      displayEmpty
                      notched={Boolean(formData.farmId)}
                      renderValue={(selected) => {
                        if (!selected) {
                          return <Typography sx={{ color: '#64748b', fontWeight: 500 }}>Select Farm</Typography>;
                        }
                        const selectedFarm = farmsList.find(farm => farm.id === selected);
                        if (!selectedFarm) return selected;
                        return (
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            {getFarmIcon(selectedFarm.farmIcon)}
                            <Typography variant="body2" sx={{ fontWeight: 500 }}>
                              {selectedFarm.farmName}
                            </Typography>
                          </Box>
                        );
                      }}
                      MenuProps={{
                        PaperProps: {
                          style: {
                            borderRadius: '8px',
                            border: '1px solid #e8f5e8',
                            boxShadow: '0 4px 16px rgba(0, 0, 0, 0.1)',
                            marginTop: '2px',
                            maxHeight: '200px',
                          },
                        },
                      }}
                    >
                      <MenuItem value="" disabled sx={{ fontStyle: 'italic', color: '#9ca3af' }}>
                        Choose a farm for this field
                      </MenuItem>
                      {farmsList.map((farm) => (
                        <MenuItem
                          key={farm.id}
                          value={farm.id}
                          sx={{
                            padding: '8px 12px',
                            borderRadius: '6px',
                            margin: '2px 4px',
                            transition: 'all 0.2s ease',
                            minHeight: 'auto',
                            '&:hover': { backgroundColor: '#f1f8e9', borderRadius: '6px' },
                            '&.Mui-selected': { backgroundColor: '#e8f5e8', '&:hover': { backgroundColor: '#e1f5e1' } },
                          }}
                        >
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, width: '100%' }}>
                            <Box sx={{ fontSize: '1rem' }}>{getFarmIcon(farm.farmIcon || 'agriculture')}</Box>
                            <Box sx={{ flex: 1, minWidth: 0 }}>
                              <Typography variant="body2" sx={{ fontWeight: 500, color: '#2d3748', lineHeight: 1.2 }}>
                                {farm.farmName || 'Unnamed Farm'}
                              </Typography>
                              <Typography variant="caption" sx={{ color: '#718096', fontSize: '0.75rem', lineHeight: 1.1 }}>
                                {formatLocationDisplay(farm.location || 'Location not set')}
                              </Typography>
                            </Box>
                          </Box>
                        </MenuItem>
                      ))}
                    </Select>
                    {errors.farmId && (
                      <Typography variant="caption" color="error" sx={{ mt: 0.5, display: 'block' }}>
                        {errors.farmId}
                      </Typography>
                    )}
                  </StyledFormControl>

                  <StyledFormControl error={!!errors.category} isMobile={isMobile}>
                    <InputLabel sx={{ fontWeight: 500 }}>Category</InputLabel>
                    <Select
                      value={formData.category ?? ''}
                      onChange={(e) => {
                        const selectedCategory = e.target.value;
                        handleInputChange('category', selectedCategory);
                        handleInputChange('subcategory', '');
                      }}
                      label="Category"
                      disabled={lockCommercial}
                    >
                      {categories && Array.isArray(categories) && categories
                        .filter(category => category != null)
                        .map((category) => (
                          <MenuItem key={category} value={category} disabled={category === 'Select Category'}>
                            {category || 'Unknown Category'}
                          </MenuItem>
                        ))}
                    </Select>
                  </StyledFormControl>

                  <StyledFormControl
                    error={!!errors.subcategory}
                    disabled={lockCommercial || !formData.category || formData.category === 'Select Category'}
                    isMobile={isMobile}
                  >
                    <InputLabel sx={{ fontWeight: 500 }}>Product type</InputLabel>
                    <Select
                      value={getSubcategorySelectValue(formData.subcategory) || ''}
                      onChange={(e) => {
                        const selected = e.target.value;
                        handleInputChange('subcategory', selected);
                        handleInputChange('selectedIcon', '');
                      }}
                      label="Product type"
                      startAdornment={
                        hasConcreteSubcategory ? (
                          <InputAdornment position="start" sx={{ mr: 0.5 }}>
                            <Box
                              component="img"
                              src={subcategoryProductImageSrc}
                              alt=""
                              sx={{ width: 22, height: 22, objectFit: 'contain', display: 'block' }}
                            />
                          </InputAdornment>
                        ) : null
                      }
                    >
                      <MenuItem value="" disabled>
                        <Typography sx={{ color: '#9e9e9e', fontSize: '0.875rem' }}>Select product type</Typography>
                      </MenuItem>
                      {formData.category &&
                        formData.category !== 'Select Category' &&
                        getCreateFieldSubcategories(formData.category, categoryData).map((subcategory, index) => (
                          <MenuItem key={subcategory || `subcat-${index}`} value={subcategory}>
                            {subcategory || 'Unknown Subcategory'}
                          </MenuItem>
                        ))}
                    </Select>
                  </StyledFormControl>

                  {(subcategoryVariantGroup || !lockCommercial) && (
                    <Box className="form-full" sx={{ mt: -0.5 }}>
                      {subcategoryVariantGroup ? (
                        <>
                          <Typography
                            variant="caption"
                            sx={{ fontWeight: 600, color: '#64748b', display: 'block', mb: 1 }}
                          >
                            {subcategoryVariantGroup.prompt}
                          </Typography>
                          <Stack direction="row" flexWrap="wrap" gap={1} alignItems="center">
                            {subcategoryVariantGroup.variants.map((variant) => {
                              const selected = formData.subcategory === variant.value;
                              const suggestion = resolveEmojiForTitle(variant.value);
                              return (
                                <Button
                                  key={variant.value}
                                  type="button"
                                  size="small"
                                  disabled={lockCommercial}
                                  onClick={() => {
                                    handleInputChange('subcategory', variant.value);
                                    handleInputChange('selectedIcon', '');
                                  }}
                                  sx={{
                                    textTransform: 'none',
                                    fontWeight: 600,
                                    borderRadius: 999,
                                    px: 1.5,
                                    py: 0.75,
                                    minWidth: 0,
                                    minHeight: 40,
                                    border: '1px solid',
                                    borderColor: selected ? variant.swatch : '#e2e8f0',
                                    bgcolor: selected ? `${variant.swatch}18` : '#fff',
                                    color: '#0f172a',
                                    boxShadow: 'none',
                                    '&:hover': {
                                      bgcolor: selected ? `${variant.swatch}24` : '#f8fafc',
                                      borderColor: variant.swatch,
                                      boxShadow: 'none',
                                    },
                                  }}
                                  startIcon={
                                    suggestion?.twemojiUrl ? (
                                      <Box
                                        component="img"
                                        src={suggestion.twemojiUrl}
                                        alt=""
                                        sx={{ width: 20, height: 20, objectFit: 'contain' }}
                                      />
                                    ) : (
                                      <span>{variant.emoji}</span>
                                    )
                                  }
                                >
                                  {variant.label}
                                </Button>
                              );
                            })}
                          </Stack>
                          {errors.subcategory &&
                          !isValidVariantValue(
                            getSubcategorySelectValue(formData.subcategory),
                            formData.subcategory
                          ) ? (
                            <Typography variant="caption" color="error" sx={{ mt: 0.75, display: 'block' }}>
                              {errors.subcategory}
                            </Typography>
                          ) : null}
                        </>
                      ) : null}

                      {!lockCommercial ? (
                        <Button
                          size="small"
                          variant="text"
                          startIcon={<Add />}
                          onClick={openCategoryRequestDialog}
                          sx={{
                            textTransform: 'none',
                            fontWeight: 600,
                            color: '#047857',
                            px: 0.5,
                            ml: -0.5,
                            mt: subcategoryVariantGroup ? 1 : 0,
                            '&:hover': { bgcolor: 'rgba(4, 120, 87, 0.06)' },
                          }}
                        >
                          Can&apos;t find it? Request category or product type
                        </Button>
                      ) : null}
                    </Box>
                  )}

                  <StyledTextField
                    className="form-full"
                    fullWidth
                    label="Product Name"
                    placeholder="The Name of The Product"
                    value={formData.productName}
                    onChange={(e) => handleInputChange('productName', e.target.value)}
                    error={!!errors.productName}
                    helperText={errors.productName}
                    isMobile={isMobile}
                  />

                  <StyledTextField
                    className="form-full"
                    fullWidth
                    label="Description"
                    placeholder="The Description of The Product"
                    value={formData.description}
                    onChange={(e) => handleInputChange('description', e.target.value)}
                    error={!!errors.description}
                    helperText={errors.description}
                    isMobile={isMobile}
                  />

                  <StyledTextField
                    className="form-full"
                    fullWidth
                    label="Short description (map popup)"
                    placeholder="One or two lines for the map card"
                    value={formData.shortDescription}
                    onChange={(e) => handleInputChange('shortDescription', e.target.value)}
                    isMobile={isMobile}
                    multiline
                    minRows={2}
                  />

                  <Box className="form-full">
                    <Typography variant="body2" sx={{ mb: 1, fontWeight: 600, color: 'text.secondary' }}>
                      Gallery images (max 5)
                    </Typography>
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mb: 1 }}>
                      {(formData.galleryImages || []).map((url, idx) => (
                        <Box key={`${url}-${idx}`} sx={{ position: 'relative' }}>
                          <Box
                            component="img"
                            src={url}
                            alt=""
                            sx={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 1, border: '1px solid #e5e7eb' }}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const next = (formData.galleryImages || []).filter((_, i) => i !== idx);
                              handleInputChange('galleryImages', next);
                            }}
                            style={{
                              position: 'absolute',
                              top: -6,
                              right: -6,
                              width: 22,
                              height: 22,
                              borderRadius: '50%',
                              border: 'none',
                              background: '#ef4444',
                              color: '#fff',
                              fontSize: 12,
                              cursor: 'pointer',
                              lineHeight: 1
                            }}
                          >
                            ×
                          </button>
                        </Box>
                      ))}
                    </Box>
                    <Button
                      variant="outlined"
                      component="label"
                      size="small"
                      disabled={galleryUploading || (formData.galleryImages || []).length >= 5}
                    >
                      {galleryUploading ? 'Uploading…' : 'Add photos'}
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        hidden
                        onChange={async (e) => {
                          const files = Array.from(e.target.files || []);
                          const room = 5 - (formData.galleryImages || []).length;
                          if (room <= 0 || !files.length) return;
                          setGalleryUploading(true);
                          const uploaded = [];
                          try {
                            for (const file of files.slice(0, room)) {
                              const fileExt = file.name.split('.').pop();
                              const fileName = `${uuidv4()}-${file.name}`;
                              const filePath = `field-gallery/${fileName}`;
                              const { error: uploadError } = await supabase.storage
                                .from('user-documents')
                                .upload(filePath, file);
                              if (uploadError) throw uploadError;
                              const { data: { publicUrl } } = supabase.storage
                                .from('user-documents')
                                .getPublicUrl(filePath);
                              uploaded.push(publicUrl);
                            }
                            handleInputChange('galleryImages', [...(formData.galleryImages || []), ...uploaded]);
                          } catch (err) {
                            console.error(err);
                            alert('Failed to upload one or more images.');
                          } finally {
                            setGalleryUploading(false);
                            e.target.value = '';
                          }
                        }}
                      />
                    </Button>
                  </Box>
                </FormStack>
              </FormSection>

              <Box sx={{ display: 'flex', flexDirection: 'column' }}>
              {/* Field Details Section */}
              <Box sx={{ ...(lockCommercial ? lockedCommercialWrapSx : {}), order: 2 }}>
                <FormSection
                  sx={
                    lockCommercial
                      ? {
                          mb: 0,
                          bgcolor: '#f1f5f9',
                          border: '1px solid #cbd5e1',
                          boxShadow: 'none',
                        }
                      : undefined
                  }
                >
                <SectionTitle sx={{ fontSize: isMobile ? '16px' : '1.5rem', borderBottomColor: lockCommercial ? '#cbd5e1' : undefined }}>
                  Field Details
                </SectionTitle>
                  {lockCommercial ? (
                    <Typography variant="caption" sx={{ display: 'block', mb: 1.5, mt: -0.5, color: '#64748b', fontWeight: 600 }}>
                      Some fields are read-only while orders are open
                    </Typography>
                  ) : null}
                <FormStack isMobile={isMobile}>
                  <FormSizeUnitRow isMobile={isMobile}>
                    <StyledTextField
                      fullWidth
                      label="Field Size"
                      placeholder="How big is your field"
                      value={formData.fieldSize}
                      onChange={(e) => handleInputChange('fieldSize', e.target.value)}
                      error={!!errors.fieldSize}
                      helperText={errors.fieldSize || ''}
                      isMobile={isMobile}
                      type="number"
                      inputProps={{ min: 0, step: 'any' }}
                      disabled={lockCommercial}
                    />
                    <StyledFormControl isMobile={isMobile} sx={{ width: '100% !important' }}>
                      <InputLabel>Unit</InputLabel>
                      <Select
                        value={formData.fieldSizeUnit}
                        onChange={(e) => handleInputChange('fieldSizeUnit', e.target.value)}
                        label="Unit"
                        disabled={lockCommercial}
                      >
                        <MenuItem value="sqm">m²</MenuItem>
                        <MenuItem value="sqft">sq. ft</MenuItem>
                        <MenuItem value="acres">acres</MenuItem>
                        <MenuItem value="hectares">hectares</MenuItem>
                      </Select>
                    </StyledFormControl>
                  </FormSizeUnitRow>

                  <StyledTextField
                    fullWidth
                    label="Select Location"
                    placeholder="Click the pin icon to select your field location"
                    value={locationAddress}
                    InputProps={{
                      readOnly: true,
                      endAdornment: (
                        <InputAdornment position="end">
                          <IconButton
                            onClick={() => setLocationPickerOpen(true)}
                            disabled={lockCommercial}
                            sx={{
                              color: '#4CAF50',
                              padding: isMobile ? '6px' : '8px',
                              '&:hover': { backgroundColor: 'rgba(76, 175, 80, 0.1)' }
                            }}
                          >
                            <LocationOn />
                          </IconButton>
                        </InputAdornment>
                      )
                    }}
                    error={!!errors.latitude || !!errors.longitude}
                    helperText={errors.latitude || errors.longitude || 'Select your field location using the map'}
                    sx={{ '& .MuiInputBase-input': { cursor: 'pointer' } }}
                    onClick={() => { if (!lockCommercial) setLocationPickerOpen(true); }}
                    isMobile={isMobile}
                    disabled={lockCommercial}
                  />

                  <Box className="form-full">
                    <Typography variant="body2" sx={{ mb: 1.5, fontWeight: 600, color: '#2d3748' }}>
                      Estimated Harvest Dates
                    </Typography>
                    <Typography variant="caption" sx={{ display: 'block', mb: 1.5, color: '#64748b' }}>
                      Dates already selected for this field are crossed out in the calendar and cannot be picked again.
                    </Typography>
                    {lockCommercial ? (
                      <Typography variant="caption" sx={{ display: 'block', mb: 1.5, color: '#64748b', fontWeight: 600 }}>
                        Harvest dates with open orders stay locked. You can still add new harvest dates and set prices for dates without orders.
                      </Typography>
                    ) : null}
                    <LocalizationProvider dateAdapter={AdapterDayjs}>
                      {(formData.harvestDates || []).map((harvestDate, index) => {
                        const normalizedHarvestDate =
                          index === 0
                            ? { ...normalizeHarvestDateEntry(harvestDate), keepSamePrice: true, sellingPrice: '' }
                            : normalizeHarvestDateEntry(harvestDate);
                        const selectedDateYmd = formatDateForInput(normalizedHarvestDate?.date);
                        const rowLocked = isHarvestRowLocked(index);
                        const showPriceChoice = index > 0;
                        const blockedDateSet = new Set(
                          (formData.harvestDates || [])
                            .filter((_, dateIndex) => dateIndex !== index)
                            .map(date => normalizeHarvestDateEntry(date).date)
                            .filter(Boolean)
                        );

                        return (
                          <HarvestDateRow
                            key={index}
                            isMobile={isMobile}
                            style={rowLocked ? { backgroundColor: '#f8fafc', borderColor: '#cbd5e1' } : undefined}
                          >
                            <DatePicker
                              value={selectedDateYmd ? dayjs(selectedDateYmd) : null}
                              open={openHarvestDateIndex === index}
                              onOpen={() => setOpenHarvestDateIndex(index)}
                              onClose={() => setOpenHarvestDateIndex((current) => (current === index ? null : current))}
                              onChange={(nextValue) => handleHarvestDateChange(
                                index,
                                'date',
                                nextValue?.isValid?.() ? nextValue.format('YYYY-MM-DD') : ''
                              )}
                              enableAccessibleFieldDOMStructure={false}
                              minDate={dayjs(minSelectableDate)}
                              shouldDisableDate={(day) => blockedDateSet.has(day.format('YYYY-MM-DD'))}
                              format="YYYY-MM-DD"
                              disabled={rowLocked}
                              slots={{
                                textField: StyledTextField,
                                day: HarvestCalendarDay,
                              }}
                              slotProps={{
                                textField: {
                                  fullWidth: true,
                                  label: 'Date',
                                  InputLabelProps: { shrink: true },
                                  isMobile,
                                  disabled: rowLocked,
                                },
                                popper: {
                                  placement: 'bottom-start',
                                  modifiers: [
                                    {
                                      name: 'flip',
                                      enabled: false,
                                    },
                                  ],
                                  sx: { zIndex: 15000 },
                                },
                                desktopPaper: {
                                  sx: {
                                    '& .MuiDateCalendar-root': {
                                      width: '300px',
                                      maxHeight: '295px',
                                    },
                                  },
                                },
                                day: {
                                  blockedDateSet,
                                },
                              }}
                            />
                            <StyledTextField
                              fullWidth
                              label="Label (optional)"
                              placeholder="e.g., First harvest, Main crop"
                              value={normalizedHarvestDate.label}
                              onChange={(e) => handleHarvestDateChange(index, 'label', e.target.value)}
                              isMobile={isMobile}
                              disabled={rowLocked}
                            />
                            {showPriceChoice ? (
                              <Box sx={{ gridColumn: '1 / -1' }}>
                                <Typography variant="body2" sx={{ fontWeight: 600, color: '#2d3748', mb: 0.75 }}>
                                  Do you want to keep the same price?
                                </Typography>
                                <RadioGroup
                                  row={!isMobile}
                                  value={normalizedHarvestDate.keepSamePrice ? 'yes' : 'no'}
                                  onChange={(e) => handleHarvestDateChange(index, 'keepSamePrice', e.target.value === 'yes')}
                                >
                                  <FormControlLabel
                                    value="yes"
                                    control={<Radio sx={{ color: '#4caf50' }} />}
                                    label="Yes"
                                    disabled={rowLocked}
                                  />
                                  <FormControlLabel
                                    value="no"
                                    control={<Radio sx={{ color: '#4caf50' }} />}
                                    label="No"
                                    disabled={rowLocked}
                                  />
                                </RadioGroup>
                                {!normalizedHarvestDate.keepSamePrice && (
                                  <Box sx={{ mt: 1.5 }}>
                                    <StyledTextField
                                      fullWidth
                                      label="Your App Selling Price"
                                      placeholder="e.g. 7.00"
                                      value={normalizedHarvestDate.sellingPrice}
                                      onChange={(e) => handleHarvestDateChange(index, 'sellingPrice', e.target.value)}
                                      error={!!errors.harvestDatePrices}
                                      helperText={errors.harvestDatePrices || 'Set a different app selling price for this harvest date.'}
                                      InputLabelProps={{ shrink: true }}
                                      InputProps={{
                                        endAdornment: (
                                          <InputAdornment position="end">{usdPerProductionUnitSuffix(formData.totalProductionUnit)}</InputAdornment>
                                        ),
                                      }}
                                      inputProps={{ min: 0, step: 'any' }}
                                      type="number"
                                      isMobile={isMobile}
                                      disabled={rowLocked}
                                    />
                                  </Box>
                                )}
                                {rowLocked ? (
                                  <Typography variant="caption" sx={{ display: 'block', mt: 1, color: '#64748b', fontWeight: 600 }}>
                                    This harvest date already has an open order, so its date and app price cannot be changed.
                                  </Typography>
                                ) : null}
                              </Box>
                            ) : null}
                            <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', justifyContent: isMobile ? 'flex-end' : 'flex-start' }}>
                              {index === (formData.harvestDates || []).length - 1 && (
                                <IconButton
                                  onClick={addHarvestDate}
                                  sx={{
                                    color: '#4caf50',
                                    backgroundColor: '#e8f5e8',
                                    '&:hover': { backgroundColor: '#c8e6c9' }
                                  }}
                                >
                                  <Add />
                                </IconButton>
                              )}
                              {(formData.harvestDates || []).length > 1 && (
                                <IconButton
                                  onClick={() => removeHarvestDate(index)}
                                  disabled={rowLocked}
                                  sx={{
                                    color: '#f44336',
                                    backgroundColor: '#ffebee',
                                    '&:hover': { backgroundColor: '#ffcdd2' }
                                  }}
                                >
                                  <Remove />
                                </IconButton>
                              )}
                            </Box>
                          </HarvestDateRow>
                        );
                      })}
                    </LocalizationProvider>
                    {errors.harvestDates && (
                      <Typography variant="caption" color="error" sx={{ display: 'block' }}>
                        {errors.harvestDates}
                      </Typography>
                    )}
                    {errors.harvestDatePrices && (
                      <Typography variant="caption" color="error" sx={{ display: 'block' }}>
                        {errors.harvestDatePrices}
                      </Typography>
                    )}
                  </Box>

                  <Box className="form-full">
                    <Typography variant="body2" sx={{ mb: 1.5, fontWeight: 600, color: '#2d3748' }}>
                      Do you have a Webcam on the field?
                    </Typography>
                    <FormChoiceRow
                      row={!isMobile}
                      columns={2}
                      isMobile={isMobile}
                      value={formData.hasWebcam ? 'Yes' : 'No'}
                      onChange={(e) => handleInputChange('hasWebcam', e.target.value === 'Yes')}
                      disabled={lockCommercial}
                      sx={{
                        ...(!lockCommercial
                          ? {
                              '& .MuiFormControlLabel-root:hover': {
                                backgroundColor: '#e8f5e8',
                                borderColor: '#4caf50',
                              },
                            }
                          : {
                              '& .MuiFormControlLabel-root': {
                                borderColor: '#cbd5e1',
                                backgroundColor: '#e8edf3',
                              },
                            }),
                      }}
                    >
                      <FormControlLabel value="Yes" control={<Radio sx={{ color: '#4caf50' }} />} label="Yes" />
                      <FormControlLabel value="No" control={<Radio sx={{ color: '#4caf50' }} />} label="No" />
                    </FormChoiceRow>
                    {formData.hasWebcam && (
                      <Box sx={{ mt: 2 }}>
                        <StyledTextField
                          fullWidth
                          label="Webcam URL"
                          placeholder="Enter the stream URL for your webcam"
                          value={formData.webcamUrl || ''}
                          onChange={(e) => handleInputChange('webcamUrl', e.target.value)}
                          error={!!errors.webcamUrl}
                          helperText={errors.webcamUrl || 'Provide a direct streaming URL (e.g., YouTube Live link)'}
                          isMobile={isMobile}
                          disabled={lockCommercial}
                        />
                      </Box>
                    )}
                  </Box>
                </FormStack>
              </FormSection>
              </Box>

              {/* Pricing Information Section */}
              <Box sx={{ ...(lockCommercial ? lockedCommercialWrapSx : {}), order: 1 }}>
                <FormSection
                  sx={
                    lockCommercial
                      ? {
                          mb: 0,
                          bgcolor: '#f1f5f9',
                          border: '1px solid #cbd5e1',
                          boxShadow: 'none',
                        }
                      : undefined
                  }
                >
                <SectionTitle sx={{ fontSize: isMobile ? '16px' : '1.5rem', borderBottomColor: lockCommercial ? '#cbd5e1' : undefined }}>
                  Pricing Information
                </SectionTitle>
                  {lockCommercial ? (
                    <Typography variant="caption" sx={{ display: 'block', mb: 1.5, mt: -0.5, color: '#64748b', fontWeight: 600 }}>
                      Shared pricing stays read-only for harvest dates that already have open orders
                    </Typography>
                  ) : null}
                <PricingStack isMobile={isMobile}>
                  <div className="pricing-full">
                    <PricingProdUnitRow isMobile={isMobile}>
                      <StyledTextField
                        fullWidth
                        label="Total production"
                        placeholder="e.g. 200"
                        type="number"
                        inputProps={{ min: 0, step: 'any' }}
                        value={formData.totalProduction}
                        onChange={(e) => handleInputChange('totalProduction', e.target.value)}
                        error={!!errors.totalProduction}
                        helperText={errors.totalProduction || 'Expected amount for one harvest'}
                        InputLabelProps={{ shrink: true }}
                        isMobile={isMobile}
                        disabled={lockCommercial}
                      />
                      <StyledFormControl
                        isMobile={isMobile}
                        sx={{ width: '100% !important', maxWidth: '100%' }}
                      >
                        <InputLabel id="total-prod-unit-label" shrink>
                          Unit
                        </InputLabel>
                        <Select
                          labelId="total-prod-unit-label"
                          label="Unit"
                          notched
                          value={normalizeTotalProductionUnit(formData.totalProductionUnit)}
                          onChange={(e) => handleInputChange('totalProductionUnit', e.target.value)}
                          disabled={lockCommercial}
                        >
                          <MenuItem value="kg">kg</MenuItem>
                          <MenuItem value="L">L (liters)</MenuItem>
                          <MenuItem value="lbs">lbs</MenuItem>
                          <MenuItem value="units">units</MenuItem>
                        </Select>
                      </StyledFormControl>
                    </PricingProdUnitRow>
                  </div>

                  <StyledTextField
                    fullWidth
                    label="Wholesale / Distribution Price"
                    placeholder="e.g. 4.00"
                    value={formData.distributionPrice}
                    onChange={(e) => handleInputChange('distributionPrice', e.target.value)}
                    error={!!errors.distributionPrice}
                    helperText={errors.distributionPrice}
                    InputLabelProps={{ shrink: true }}
                    InputProps={{
                      endAdornment: (
                        <InputAdornment position="end">{usdPerProductionUnitSuffix(formData.totalProductionUnit)}</InputAdornment>
                      ),
                    }}
                    inputProps={{ min: 0, step: 'any' }}
                    type="number"
                    isMobile={isMobile}
                    disabled={lockCommercial}
                  />
                  <StyledTextField
                    fullWidth
                    label="Retail Supermarket Price"
                    placeholder="e.g. 8.00"
                    value={formData.retailPrice}
                    onChange={(e) => handleInputChange('retailPrice', e.target.value)}
                    error={!!errors.retailPrice}
                    helperText={errors.retailPrice}
                    InputLabelProps={{ shrink: true }}
                    InputProps={{
                      endAdornment: (
                        <InputAdornment position="end">{usdPerProductionUnitSuffix(formData.totalProductionUnit)}</InputAdornment>
                      ),
                    }}
                    inputProps={{ min: 0, step: 'any' }}
                    type="number"
                    isMobile={isMobile}
                    disabled={lockCommercial}
                  />

                  <StyledTextField
                    className="pricing-full"
                    fullWidth
                    label="Your App Selling Price"
                    placeholder="e.g. 7.00"
                    value={formData.sellingPrice}
                    onChange={(e) => handleInputChange('sellingPrice', e.target.value)}
                    error={!!errors.sellingPrice}
                    helperText={
                      errors.sellingPrice ||
                      (baseSellingPriceLocked
                        ? 'Locked because one or more open orders still use the shared app selling price.'
                        : `Sharecrop suggested: ${formData.suggestedPrice || '0.00'} ${usdPerProductionUnitSuffix(formData.totalProductionUnit)}`)
                    }
                    FormHelperTextProps={{
                      sx: {
                        color: errors.sellingPrice
                          ? undefined
                          : (baseSellingPriceLocked ? '#64748b' : '#059669'),
                        fontStyle: baseSellingPriceLocked ? 'normal' : 'italic',
                        fontWeight: errors.sellingPrice ? undefined : 600,
                        mt: 0.75,
                      },
                    }}
                    InputLabelProps={{ shrink: true }}
                    InputProps={{
                      endAdornment: (
                        <InputAdornment position="end">{usdPerProductionUnitSuffix(formData.totalProductionUnit)}</InputAdornment>
                      ),
                    }}
                    inputProps={{ min: 0, step: 'any' }}
                    type="number"
                    isMobile={isMobile}
                    disabled={lockCommercial && baseSellingPriceLocked}
                  />

                  <StyledTextField
                    fullWidth
                    label="% of harvest to sell in the app"
                    placeholder="e.g. 80"
                    value={formData.sellingAmount}
                    onChange={(e) => handleInputChange('sellingAmount', e.target.value)}
                    error={!!errors.sellingAmount}
                    helperText={errors.sellingAmount || ' '}
                    InputLabelProps={{ shrink: true }}
                    InputProps={{
                      endAdornment: <InputAdornment position="end">%</InputAdornment>,
                    }}
                    inputProps={{ min: 0, max: 100, step: 'any' }}
                    type="number"
                    isMobile={isMobile}
                    disabled={lockCommercial}
                  />
                  {((String(formData.sellingAmount || '').trim() !== '') ||
                    (String(formData.sellingPrice || '').trim() !== '')) && (
                    <Box
                      className="pricing-full"
                      sx={{
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'center',
                        pt: 0.25,
                      }}
                    >
                      <Typography sx={{ fontSize: '0.75rem', fontStyle: 'italic', color: '#64748b', lineHeight: 1.3 }}>
                        potential TOTAL APP income
                      </Typography>
                      <Typography sx={{ fontSize: '0.95rem', fontWeight: 700, color: '#2e7d32', lineHeight: 1.35, mt: 0.25 }}>
                        {formData.potentialIncome || '0.00'} $
                      </Typography>
                    </Box>
                  )}
                </PricingStack>
              </FormSection>
              </Box>
              </Box>

              {/* Shipping & Delivery Section */}
              <Box sx={lockCommercial ? lockedCommercialWrapSx : undefined}>
                <FormSection
                  sx={
                    lockCommercial
                      ? {
                          mb: 0,
                          bgcolor: '#f1f5f9',
                          border: '1px solid #cbd5e1',
                          boxShadow: 'none',
                        }
                      : undefined
                  }
                >
                <SectionTitle sx={{ fontSize: isMobile ? '16px' : '1.5rem', borderBottomColor: lockCommercial ? '#cbd5e1' : undefined }}>
                  Shipping & Delivery
                </SectionTitle>
                  {lockCommercial ? (
                    <Typography variant="caption" sx={{ display: 'block', mb: 1.5, mt: -0.5, color: '#64748b', fontWeight: 600 }}>
                      Read-only while orders are open
                    </Typography>
                  ) : null}
                <FormStack isMobile={isMobile}>
                  <Box className="form-full">
                    <Typography variant="body2" sx={{ mb: 1.5, color: 'text.secondary' }}>
                      Can buyers get this harvest sent to them, pick it up at the farm, or both?
                    </Typography>
                    <FormChoiceRow
                      row={!isMobile}
                      columns={3}
                      isMobile={isMobile}
                      value={formData.shippingOption}
                      onChange={(e) => handleInputChange('shippingOption', e.target.value)}
                      disabled={lockCommercial}
                      sx={{
                        ...(!lockCommercial
                          ? {
                              '& .MuiFormControlLabel-root:hover': {
                                backgroundColor: '#e8f5e8',
                                borderColor: '#4caf50',
                              },
                            }
                          : {
                              '& .MuiFormControlLabel-root': {
                                backgroundColor: '#e8edf3',
                                borderColor: '#cbd5e1',
                              },
                            }),
                      }}
                    >
                      <FormControlLabel value="Shipping" control={<Radio sx={{ color: '#4caf50' }} />} label="Shipping" />
                      <FormControlLabel value="Pickup" control={<Radio sx={{ color: '#4caf50' }} />} label="Pickup" />
                      <FormControlLabel value="Both" control={<Radio sx={{ color: '#4caf50' }} />} label="Both" />
                    </FormChoiceRow>
                    {formData.shippingOption === 'Pickup' ? (
                      <Typography variant="caption" sx={{ display: 'block', mt: 1.5, color: 'text.secondary' }}>
                        Delivery timing and delivery-area settings are hidden because you chose pickup only.
                      </Typography>
                    ) : null}
                  </Box>

                  {offersHomeDelivery ? (
                    <StyledTextField
                      className="form-full"
                      fullWidth
                      type="text"
                      inputMode="numeric"
                      label="Typical delivery time (days)"
                      placeholder="e.g. 5"
                      value={formData.estimatedDeliveryDays}
                      onChange={(e) => handleInputChange('estimatedDeliveryDays', e.target.value)}
                      InputLabelProps={{ shrink: true }}
                      error={!!errors.estimatedDeliveryDays}
                      helperText={errors.estimatedDeliveryDays || 'Optional. Whole days from harvest to the buyer (1–366).'}
                      isMobile={isMobile}
                      disabled={lockCommercial}
                    />
                  ) : null}

                  {offersHomeDelivery ? (
                  <Box className="form-full">
                    <Typography variant="subtitle1" sx={{ mb: 0.5, fontWeight: 600, color: '#2d3748' }}>
                      Where home delivery is allowed
                    </Typography>
                    <Typography variant="body2" sx={{ mb: 2, color: 'text.secondary' }}>
                      {deliveryAreaIntro}
                    </Typography>

                    {!showDestinationEditor ? (
                      <Box>
                        <FormChoiceRow
                          row={!isMobile}
                          columns={3}
                          isMobile={isMobile}
                          value={formData.shippingScope}
                          onChange={(e) => handleInputChange('shippingScope', e.target.value)}
                          disabled={lockCommercial}
                          sx={{
                            mb: 2,
                            ...(!lockCommercial
                              ? {
                                  '& .MuiFormControlLabel-root:hover': {
                                    backgroundColor: '#e8f5e8',
                                    borderColor: '#4caf50',
                                  },
                                }
                              : {
                                  '& .MuiFormControlLabel-root': {
                                    backgroundColor: '#e8edf3',
                                    borderColor: '#cbd5e1',
                                  },
                                }),
                          }}
                        >
                          <FormControlLabel value="Global" control={<Radio sx={{ color: '#4caf50' }} />} label="Worldwide" />
                          <FormControlLabel value="Country" control={<Radio sx={{ color: '#4caf50' }} />} label="My country only" />
                          <FormControlLabel value="City" control={<Radio sx={{ color: '#4caf50' }} />} label="My city only" />
                        </FormChoiceRow>
                        {formData.shippingScope === 'Global' ? (
                          <Typography variant="caption" sx={{ display: 'block', mb: 2, color: '#64748b', fontStyle: 'italic', backgroundColor: '#f1f5f9', p: 1, borderRadius: 1 }}>
                            Rates at checkout depend on destination and weight.
                          </Typography>
                        ) : null}
                        {!lockCommercial ? (
                          <Button
                            variant="text"
                            size="small"
                            onClick={() => setUseSpecificDeliveryList(true)}
                            sx={{ textTransform: 'none', p: 0, justifyContent: 'flex-start' }}
                          >
                            I ship to a custom list of countries or cities…
                          </Button>
                        ) : null}
                      </Box>
                    ) : (
                      <Box>
                        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, mb: 2 }}>
                          {!lockCommercial && !hasDestinationRules ? (
                            <Button
                              variant="text"
                              size="small"
                              onClick={() => setUseSpecificDeliveryList(false)}
                              sx={{ textTransform: 'none' }}
                            >
                              ← Back to simple rule
                            </Button>
                          ) : null}
                          {!lockCommercial && hasDestinationRules ? (
                            <Button
                              variant="text"
                              size="small"
                              color="secondary"
                              onClick={() => {
                                setShippingCountryCodes([]);
                                setShippingCityRows([emptyShippingCityRow()]);
                                setUseSpecificDeliveryList(false);
                              }}
                              sx={{ textTransform: 'none' }}
                            >
                              Clear list & use simple rule
                            </Button>
                          ) : null}
                        </Box>

                        <Autocomplete
                          multiple
                          disableCloseOnSelect
                          options={ISO2_COUNTRY_OPTIONS}
                          getOptionLabel={(o) => `${o.name} (${o.code})`}
                          isOptionEqualToValue={(a, b) => a.code === b.code}
                          value={ISO2_COUNTRY_OPTIONS.filter((o) => shippingCountryCodes.includes(o.code))}
                          onChange={(_, newVal) => {
                            if (lockCommercial) return;
                            setShippingCountryCodes(newVal.map((o) => o.code));
                          }}
                          disabled={lockCommercial}
                          sx={{ width: '100%', mb: 2 }}
                          slotProps={{ popper: { sx: { zIndex: 15000 } } }}
                          renderTags={(value, getTagProps) =>
                            value.map((option, index) => (
                              <Chip
                                {...getTagProps({ index })}
                                key={option.code}
                                label={option.name}
                                size="small"
                                title={`${option.name} (${option.code})`}
                              />
                            ))
                          }
                          renderInput={(params) => (
                            <StyledTextField
                              {...params}
                              label="Whole countries you deliver to"
                              placeholder="Type to search"
                              isMobile={isMobile}
                              sx={{ width: '100%', minWidth: 0 }}
                            />
                          )}
                        />

                        <Typography variant="caption" sx={{ display: 'block', mb: 1, color: 'text.secondary' }}>
                          Or specific places — choose country, then state/province (city optional):
                        </Typography>
                        {(shippingCityRows || []).map((row, index) => (
                          <ShippingPlaceRow key={index} isMobile={isMobile}>
                            <Autocomplete
                              options={ISO2_COUNTRY_OPTIONS}
                              getOptionLabel={(o) => `${o.name} (${o.code})`}
                              isOptionEqualToValue={(a, b) => a.code === b.code}
                              value={ISO2_COUNTRY_OPTIONS.find((o) => o.code === row.countryCode) || null}
                              onChange={(_, v) => {
                                if (lockCommercial) return;
                                setShippingCityRows((prev) => {
                                  const next = [...prev];
                                  next[index] = {
                                    ...emptyShippingCityRow(),
                                    countryCode: v?.code || '',
                                  };
                                  return next;
                                });
                              }}
                              disabled={lockCommercial}
                              slotProps={{ popper: { sx: { zIndex: 15000 } } }}
                              renderInput={(params) => (
                                <StyledTextField
                                  {...params}
                                  label="Country for this row"
                                  isMobile={isMobile}
                                  sx={{ width: '100%', minWidth: 0 }}
                                />
                              )}
                            />
                            <ShippingStateAutocomplete
                              countryCode={row.countryCode}
                              value={row}
                              disabled={lockCommercial}
                              isMobile={isMobile}
                              error={Boolean(errors.shippingCityRows)}
                              onChange={(nextRow) => {
                                if (lockCommercial) return;
                                setShippingCityRows((prev) => {
                                  const next = [...prev];
                                  next[index] = nextRow;
                                  return next;
                                });
                              }}
                            />
                            <ShippingCityAutocomplete
                              countryCode={row.countryCode}
                              regionCode={row.regionCode}
                              regionName={row.region}
                              value={row}
                              onChange={(nextRow) => {
                                if (lockCommercial) return;
                                setShippingCityRows((prev) => {
                                  const next = [...prev];
                                  next[index] = nextRow;
                                  return next;
                                });
                              }}
                              disabled={lockCommercial}
                              isMobile={isMobile}
                              error={Boolean(errors.shippingCityRows)}
                            />
                            {!lockCommercial && shippingCityRows.length > 1 ? (
                              <IconButton
                                size="small"
                                color="error"
                                onClick={() =>
                                  setShippingCityRows((prev) =>
                                    prev.length <= 1 ? prev : prev.filter((_, i) => i !== index)
                                  )
                                }
                                aria-label="Remove this place row"
                                sx={{ justifySelf: isMobile ? 'end' : 'center', mt: isMobile ? 0 : 1 }}
                              >
                                <Remove fontSize="small" />
                              </IconButton>
                            ) : <span />}
                          </ShippingPlaceRow>
                        ))}
                        {!lockCommercial ? (
                          <Button
                            size="small"
                            startIcon={<Add />}
                            onClick={() => setShippingCityRows((prev) => [...prev, emptyShippingCityRow()])}
                            sx={{ mt: 0.5, mb: 1, textTransform: 'none' }}
                          >
                            Add another place
                          </Button>
                        ) : null}
                        {errors.shippingCityRows ? (
                          <Typography color="error" variant="caption" sx={{ display: 'block', mb: 1 }}>
                            {errors.shippingCityRows}
                          </Typography>
                        ) : null}

                        {!hasDestinationRules ? (
                          <Box sx={{ mt: 2, pt: 2, borderTop: '1px solid', borderColor: 'divider' }}>
                            <Typography variant="body2" sx={{ mb: 1, fontWeight: 600, color: '#2d3748' }}>
                              Simple rule (until you add countries or places above)
                            </Typography>
                            <FormChoiceRow
                              row={!isMobile}
                              columns={3}
                              isMobile={isMobile}
                              value={formData.shippingScope}
                              onChange={(e) => handleInputChange('shippingScope', e.target.value)}
                              disabled={lockCommercial}
                              sx={{
                                mb: formData.shippingScope === 'Global' ? 1 : 0,
                                ...(!lockCommercial
                                  ? {
                                      '& .MuiFormControlLabel-root:hover': {
                                        backgroundColor: '#e8f5e8',
                                        borderColor: '#4caf50',
                                      },
                                    }
                                  : {
                                      '& .MuiFormControlLabel-root': {
                                        backgroundColor: '#e8edf3',
                                        borderColor: '#cbd5e1',
                                      },
                                    }),
                              }}
                            >
                              <FormControlLabel value="Global" control={<Radio sx={{ color: '#4caf50' }} />} label="Worldwide" />
                              <FormControlLabel value="Country" control={<Radio sx={{ color: '#4caf50' }} />} label="My country only" />
                              <FormControlLabel value="City" control={<Radio sx={{ color: '#4caf50' }} />} label="My city only" />
                            </FormChoiceRow>
                            {formData.shippingScope === 'Global' ? (
                              <Typography variant="caption" sx={{ display: 'block', color: '#64748b', fontStyle: 'italic', backgroundColor: '#f1f5f9', p: 1, borderRadius: 1 }}>
                                Rates at checkout depend on destination and weight.
                              </Typography>
                            ) : null}
                          </Box>
                        ) : (
                          <Box
                            sx={{
                              mt: 2,
                              p: 1.5,
                              borderRadius: 1,
                              bgcolor: 'rgba(76, 175, 80, 0.08)',
                              border: '1px solid rgba(76, 175, 80, 0.35)',
                            }}
                          >
                            <Typography variant="body2" sx={{ color: '#1b5e20' }}>
                              <strong>Delivering to:</strong> {shippingDestinationsSummary(shippingDestinationsDraft)}
                            </Typography>
                          </Box>
                        )}
                      </Box>
                    )}
                  </Box>
                  ) : null}

                  {offersHomeDelivery ? (
                  <Box className="form-full">
                    <Typography variant="body2" sx={{ mb: 1, fontWeight: 600, color: '#2d3748' }}>
                      Delivery Charges configuration
                    </Typography>
                    <Box sx={{
                      mb: 2,
                      p: 2,
                      borderRadius: '12px',
                      backgroundColor: '#fff5f5',
                      border: '1px solid #feb2b2',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 1
                    }}>
                      <Typography
                        variant="subtitle2"
                        sx={{ color: '#c53030', fontWeight: 800, fontStyle: 'italic', display: 'flex', alignItems: 'center', gap: 1 }}
                      >
                        ✨ Suggested Delivery Rates by Sharecrop
                      </Typography>
                      <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: '6px 16px', width: '100%' }}>
                        <Typography variant="caption" sx={{ color: '#742a2a', fontStyle: 'italic' }}>
                          0–12 {productionUnitLabel(formData.totalProductionUnit)}
                        </Typography>
                        <Typography variant="caption" sx={{ color: '#742a2a', fontWeight: 700, fontStyle: 'italic', textAlign: 'right' }}>
                          $15.00 USD
                        </Typography>
                        <Typography variant="caption" sx={{ color: '#742a2a', fontStyle: 'italic' }}>
                          13–36 {productionUnitLabel(formData.totalProductionUnit)}
                        </Typography>
                        <Typography variant="caption" sx={{ color: '#742a2a', fontWeight: 700, fontStyle: 'italic', textAlign: 'right' }}>
                          $25.00 USD
                        </Typography>
                        <Typography variant="caption" sx={{ color: '#742a2a', fontStyle: 'italic' }}>
                          37–1000 {productionUnitLabel(formData.totalProductionUnit)}
                        </Typography>
                        <Typography variant="caption" sx={{ color: '#742a2a', fontWeight: 700, fontStyle: 'italic', textAlign: 'right' }}>
                          $25.00 USD
                        </Typography>
                      </Box>
                    </Box>

                    {(formData.deliveryCharges || []).map((charge, index) => (
                      <Box key={index} sx={{ mb: 1.5 }}>
                        <DeliveryTierRow isMobile={isMobile}>
                          <StyledTextField
                            fullWidth
                            label={`Upto (${productionUnitLabel(formData.totalProductionUnit)})`}
                            placeholder={productionUnitLabel(formData.totalProductionUnit)}
                            value={charge?.upto ?? ''}
                            onChange={(e) => updateDeliveryCharge(index, 'upto', e.target.value)}
                            isMobile={isMobile}
                            type="number"
                            inputProps={{ min: 0, step: 'any' }}
                            disabled={lockCommercial}
                          />
                          <StyledTextField
                            fullWidth
                            label="Amount ($)"
                            placeholder="$"
                            value={charge?.amount ?? ''}
                            onChange={(e) => updateDeliveryCharge(index, 'amount', e.target.value)}
                            isMobile={isMobile}
                            type="number"
                            inputProps={{ min: 0, step: 'any' }}
                            disabled={lockCommercial}
                          />
                          {(formData.deliveryCharges || []).length > 1 ? (
                            <IconButton size="small" onClick={() => removeDeliveryCharge(index)} color="error" disabled={lockCommercial} sx={{ justifySelf: isMobile ? 'end' : 'center' }}>
                              <Remove fontSize="small" />
                            </IconButton>
                          ) : <span />}
                        </DeliveryTierRow>
                        <Typography variant="caption" sx={{ color: '#d32f2f', fontWeight: 'bold', fontStyle: 'italic' }}>
                          ✨ Value Suggestion by Sharecrop
                        </Typography>
                        {parseFloat(charge?.upto) >= 37 && (
                          <Typography variant="caption" sx={{ display: 'block', mt: 0.2, color: '#d32f2f', fontWeight: 500, fontStyle: 'italic' }}>
                            ⚠️ For 37kg+, cost is more than $25 and increases with weight.
                          </Typography>
                        )}
                      </Box>
                    ))}
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1 }}>
                      <Button
                        startIcon={<Add />}
                        onClick={addDeliveryCharge}
                        size="small"
                        disabled={lockCommercial}
                        sx={{ textTransform: 'none' }}
                      >
                        Add Charge Tier
                      </Button>
                      <Button
                        variant="outlined"
                        size="small"
                        onClick={applyRecommendedRates}
                        disabled={lockCommercial}
                        sx={{
                          textTransform: 'none',
                          borderColor: '#ffcc00',
                          color: '#d4a017',
                          '&:hover': { backgroundColor: '#fff9e6', borderColor: '#d4a017' }
                        }}
                      >
                        Apply Recommended Rates
                      </Button>
                    </Box>
                  </Box>
                  ) : null}
                </FormStack>
              </FormSection>
              </Box>
            </Box>
          );
        })()}
      </StyledDialogContent >

      {/* Location Picker Dialog */}
      < LocationPicker
        open={locationPickerOpen}
        onClose={() => setLocationPickerOpen(false)}
        onLocationSelect={handleLocationSelect}
        initialLocation={
          formData.latitude && formData.longitude ? {
            lat: parseFloat(formData.latitude) || 0,
            lng: parseFloat(formData.longitude) || 0
          } : null
        }
      />

      <Dialog
        open={categoryRequestOpen}
        onClose={() => !categoryRequestBusy && setCategoryRequestOpen(false)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ fontWeight: 700, pr: 6, position: 'relative' }}>
          Request missing option
          <IconButton
            aria-label="Close"
            onClick={() => setCategoryRequestOpen(false)}
            disabled={categoryRequestBusy}
            sx={{ position: 'absolute', right: 8, top: 8 }}
          >
            <Close />
          </IconButton>
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            Most of the time you only need a product type under an existing category.
          </Typography>
          <ToggleButtonGroup
            exclusive
            fullWidth
            size="small"
            value={categoryRequestKind}
            onChange={(_e, v) => {
              if (!v) return;
              setCategoryRequestKind(v);
              setCategoryRequestMsg(null);
            }}
            sx={{
              mb: 2,
              '& .MuiToggleButton-root': {
                textTransform: 'none',
                fontWeight: 600,
                fontSize: '0.8rem',
                py: 0.75,
              },
            }}
          >
            <ToggleButton value="subcategory">Product type</ToggleButton>
            <ToggleButton value="category">New category</ToggleButton>
          </ToggleButtonGroup>

          <Stack spacing={1.5}>
            {categoryRequestKind === 'subcategory' ? (
              <FormControl fullWidth size="small">
                <InputLabel>Under category</InputLabel>
                <Select
                  label="Under category"
                  value={categoryRequestParent}
                  onChange={(e) => setCategoryRequestParent(e.target.value)}
                  disabled={categoryRequestBusy}
                >
                  {Object.keys(categoryData || {}).map((parent) => (
                    <MenuItem key={parent} value={parent}>
                      {parent}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            ) : null}
            <TextField
              autoFocus
              fullWidth
              size="small"
              label={categoryRequestKind === 'subcategory' ? 'Product type name' : 'Category name'}
              placeholder={categoryRequestKind === 'subcategory' ? 'e.g. Blueberry' : 'e.g. Herbs'}
              value={categoryRequestTitle}
              onChange={(e) => setCategoryRequestTitle(e.target.value)}
              disabled={categoryRequestBusy}
              inputProps={{ maxLength: 80 }}
              helperText={
                categoryRequestKind === 'subcategory'
                  ? categoryRequestParent
                    ? `Will appear under ${categoryRequestParent} after approval`
                    : 'Pick a parent category'
                  : 'Creates a new top-level category after approval'
              }
            />
            {categoryRequestEmojiSuggestion?.emoji ? (
              <Stack
                direction="row"
                alignItems="center"
                spacing={1.25}
                sx={{
                  px: 1.25,
                  py: 1,
                  borderRadius: 1.5,
                  bgcolor: 'rgba(5, 150, 105, 0.06)',
                  border: '1px solid',
                  borderColor: 'rgba(5, 150, 105, 0.2)',
                }}
              >
                <Box
                  component="img"
                  src={categoryRequestEmojiSuggestion.twemojiUrl}
                  alt=""
                  sx={{ width: 36, height: 36, objectFit: 'contain' }}
                />
                <Box>
                  <Typography variant="body2" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
                    {categoryRequestEmojiSuggestion.emoji} Suggested icon
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Saved with your request; becomes permanent when an admin approves.
                  </Typography>
                </Box>
              </Stack>
            ) : categoryRequestTitle.trim().length >= 2 ? (
              <Typography variant="caption" color="text.secondary">
                No matching emoji yet — admin can still assign an icon after approval.
              </Typography>
            ) : null}
          </Stack>
          {categoryRequestMsg && (
            <Alert severity={categoryRequestMsg.type} sx={{ mt: 2 }}>
              {categoryRequestMsg.text}
            </Alert>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setCategoryRequestOpen(false)} disabled={categoryRequestBusy}>
            Close
          </Button>
          <Button
            variant="contained"
            onClick={submitCategoryRequest}
            disabled={categoryRequestBusy}
            sx={{ bgcolor: '#4CAF50', '&:hover': { bgcolor: '#4CAF50' } }}
          >
            {categoryRequestBusy ? 'Sending…' : 'Submit request'}
          </Button>
          {categoryRequestMsg?.type === 'success' && (
            <Button
              onClick={() => {
                setCategoryRequestOpen(false);
                reloadCategories();
              }}
            >
              Done
            </Button>
          )}
        </DialogActions>
      </Dialog>

      {/* Only show standard actions if we are in the normal form state */}
      {
        (!checkingLicense &&
          (user?.approval_status || (user?.is_active ? 'approved' : 'pending')) === 'approved' &&
          farmsList && farmsList.length > 0) && (
          <StyledDialogActions isMobile={isMobile}>
            <StyledButton
              onClick={handleClose}
              variant="outlined"
              isMobile={isMobile}
            >
              Cancel
            </StyledButton>
            <StyledButton
              onClick={handleSubmit}
              variant="contained"
              disabled={isSubmitting}
              isMobile={isMobile}
              sx={{
                backgroundColor: '#4caf50',
                '&:hover': {
                  backgroundColor: '#45a049'
                }
              }}
            >
              {isSubmitting ? 'Creating...' : (editMode ? (lockCommercial ? 'Save listing details' : 'Update Field') : 'Create Field')}
            </StyledButton>
          </StyledDialogActions>
        )
      }
    </StyledDialog >
  );
};

export default CreateFieldForm;

// Function to format location to show only city and country
const formatLocationDisplay = (location) => {
  if (!location) return '';

  const parts = location.split(', ');
  if (parts.length >= 2) {
    // If we have at least 2 parts, take the first (city) and last (country)
    const city = parts[0];
    const country = parts[parts.length - 1];
    return `${city}, ${country}`;
  }

  // If only one part or less, return as is
  return location;
};
