import React, { useMemo, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box,
  Typography,
  Stack,
  Button,
  Chip,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TableContainer,
  IconButton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Divider,
  Tooltip,
  MenuItem,
  Select,
  FormControl,
  Paper,
  Avatar,
  Alert,
  AlertTitle,
  TextField,
} from '@mui/material';
import {
  Visibility,
  LocationOn,
  LocalShipping,
  Receipt,
  CheckCircle,
  HighlightOff,
} from '@mui/icons-material';
import HarvestProgressBar from '../Common/HarvestProgressBar';
import { orderService } from '../../services/orders';
import { canSelectShippedOrCompletedStatus, getOrderHarvestYmd } from '../../utils/orderHarvestGate';
import { formatShippingLeadAfterHarvest, getEstimatedDeliveryLeadDays } from '../../utils/fieldEstimatedDelivery';
import {
  getDeliverableHarvest,
  getHarvestUrgency,
  urgencyChipSx,
} from '../../utils/farmerOrderHarvestDisplay';
import { pastSeasonOrderLabel } from '../../utils/pastSeasonOrder';
import {
  ORDER_STATUS_LABELS,
  normalizeOrderStatus,
  orderProductIconSrc,
  orderHarvestProgressItem,
  harvestDateDisplay,
  isDeliveryMode,
  shippingModeLabel,
  formatFarmerOrderRow,
  parseDeliveryAddressFromNotes,
} from '../../utils/formatFarmerOrderRow';

/** Status dropdown — MenuItems must stay direct Select children (no Tooltip wrappers) or MUI shows a blank value. */
export function FarmerOrderStatusSelect({
  order,
  updatingStatus,
  onChange,
  fullWidth = true,
  size = 'small',
}) {
  const status = normalizeOrderStatus(order?.status);
  const harvestOk = canSelectShippedOrCompletedStatus(order);
  const ymd = getOrderHarvestYmd(order);
  const shipDisabled = !harvestOk && status !== 'shipped';
  const doneDisabled = !harvestOk && status !== 'completed';
  const lockHint = ymd
    ? `Available on or after harvest (${ymd})`
    : 'Set a harvest date on the order before Shipped or Completed.';
  const color =
    status === 'active' ? '#1d4ed8' :
    status === 'completed' ? '#059669' :
    status === 'shipped' ? '#0369a1' :
    status === 'pending' ? '#d97706' :
    '#ef4444';

  return (
    <Tooltip
      title={status === 'cancelled' ? 'Cancelled orders cannot be changed.' : ''}
      disableHoverListener={status !== 'cancelled'}
    >
      <FormControl size={size} fullWidth={fullWidth}>
        <Select
          value={status}
          displayEmpty
          renderValue={(selected) => ORDER_STATUS_LABELS[selected] || selected || '—'}
          onChange={(e) => {
            const next = normalizeOrderStatus(e.target.value);
            if (next === status) return;
            onChange(order, next);
          }}
          disabled={updatingStatus || status === 'cancelled'}
          sx={{
            borderRadius: 1.5,
            fontSize: '0.75rem',
            height: 32,
            backgroundColor: status === 'pending' ? '#fffbeb' : 'white',
            '& .MuiSelect-select': {
              py: 0.5,
              fontWeight: 600,
              color,
            },
          }}
        >
          <MenuItem value="active" sx={{ fontSize: '0.75rem', fontWeight: 600, color: '#1d4ed8' }}>
            Active
          </MenuItem>
          <MenuItem
            value="shipped"
            disabled={shipDisabled}
            title={shipDisabled ? lockHint : undefined}
            sx={{ fontSize: '0.75rem', fontWeight: 600, color: shipDisabled ? '#94a3b8' : '#0369a1' }}
          >
            Shipped
          </MenuItem>
          <MenuItem
            value="completed"
            disabled={doneDisabled}
            title={doneDisabled ? lockHint : undefined}
            sx={{ fontSize: '0.75rem', fontWeight: 600, color: doneDisabled ? '#94a3b8' : '#059669' }}
          >
            Completed
          </MenuItem>
          <MenuItem value="cancelled" sx={{ fontSize: '0.75rem', fontWeight: 600, color: '#ef4444' }}>
            Cancelled
          </MenuItem>
        </Select>
      </FormControl>
    </Tooltip>
  );
}

/**
 * Farm-orders style table for a list of farmer orders.
 * Pass raw API orders + optional field; rows are formatted internally.
 */
export default function FarmerOrdersTable({
  orders = [],
  field = null,
  emptyTitle = 'No orders yet',
  emptySubtitle = 'Orders from buyers will appear here.',
  hideFieldColumn = false,
  compact = false,
  onOrdersChanged,
}) {
  const navigate = useNavigate();
  const [rows, setRows] = useState([]);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [refundActionLoading, setRefundActionLoading] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [error, setError] = useState(null);
  const [harvestCompleteOpen, setHarvestCompleteOpen] = useState(false);
  const [harvestOrder, setHarvestOrder] = useState(null);
  const [harvestAmount, setHarvestAmount] = useState('');
  const [harvestUnit, setHarvestUnit] = useState('kg');
  const [harvestNote, setHarvestNote] = useState('');
  const [harvestFormError, setHarvestFormError] = useState(null);

  React.useEffect(() => {
    const formatted = (orders || []).map((o) => formatFarmerOrderRow(o, field || {}));
    setRows(formatted);
  }, [orders, field]);

  const doStatusUpdate = useCallback(
    async (orderId, newStatus, extra = {}) => {
      if (!orderId || !newStatus) return false;
      setError(null);
      setUpdatingStatus(true);
      try {
        await orderService.updateOrderStatus(orderId, newStatus, extra);
        setRows((prev) => prev.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o)));
        if (selectedOrder?.id === orderId) {
          setSelectedOrder((prev) => (prev ? { ...prev, status: newStatus } : null));
        }
        onOrdersChanged?.();
        return true;
      } catch (err) {
        setError(err.response?.data?.error || err.message || 'Could not update order status');
        return false;
      } finally {
        setUpdatingStatus(false);
      }
    },
    [selectedOrder?.id, onOrdersChanged]
  );

  const handleStatusChange = async (order, newStatus) => {
    if (!order?.id || !newStatus) return;
    const current = normalizeOrderStatus(order.status);
    const next = normalizeOrderStatus(newStatus);
    if (current === next) return;

    if (next === 'completed' && current !== 'completed') {
      setHarvestOrder(order);
      setHarvestAmount('');
      setHarvestUnit(
        (order.total_production_unit && String(order.total_production_unit).trim()) || 'kg'
      );
      setHarvestNote('');
      setHarvestFormError(null);
      setHarvestCompleteOpen(true);
      return;
    }
    await doStatusUpdate(order.id, next, {});
  };

  const submitHarvestComplete = async () => {
    if (!harvestOrder?.id) return;
    const n = parseFloat(String(harvestAmount).replace(/,/g, ''));
    if (Number.isNaN(n) || n <= 0) {
      setHarvestFormError('Enter a positive number for the total amount you actually harvested.');
      return;
    }
    const unit = (harvestUnit || 'kg').trim() || 'kg';
    setHarvestFormError(null);
    const ok = await doStatusUpdate(harvestOrder.id, 'completed', {
      declared_harvest: {
        amount: n,
        unit,
        notes: harvestNote?.trim() || undefined,
      },
    });
    if (ok) {
      setHarvestCompleteOpen(false);
      setHarvestOrder(null);
    }
  };

  const handleApproveRefund = async (requestId) => {
    if (!requestId) return;
    if (
      !window.confirm(
        'Approve this refund? The order will be cancelled and coins returned to the buyer.'
      )
    ) {
      return;
    }
    try {
      setError(null);
      setRefundActionLoading(true);
      await orderService.resolveRefundRequest(requestId, { action: 'approve' });
      onOrdersChanged?.();
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Could not approve refund');
    } finally {
      setRefundActionLoading(false);
    }
  };

  const handleRejectRefund = async (requestId) => {
    if (!requestId) return;
    const note = window.prompt('Optional note for declining this refund:') || '';
    try {
      setError(null);
      setRefundActionLoading(true);
      await orderService.resolveRefundRequest(requestId, {
        action: 'reject',
        farmer_note: note.trim() || undefined,
      });
      onOrdersChanged?.();
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Could not decline refund');
    } finally {
      setRefundActionLoading(false);
    }
  };

  const handleViewDetails = (order) => {
    setSelectedOrder(order);
    setDetailsOpen(true);
  };

  const handleViewOnMap = (order) => {
    if (order.field_id) navigate(`/farmer?field_id=${order.field_id}`);
  };

  const handleGoEnterHarvest = (order, e) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    if (!order?.field_id) {
      navigate('/farmer/my-fields');
      return;
    }
    navigate(`/farmer/my-fields?field_id=${order.field_id}`);
  };

  const cellSx = useMemo(
    () => ({ fontWeight: 600, color: '#475569', fontSize: compact ? '0.72rem' : '0.8rem', py: compact ? 1 : 1.5 }),
    [compact]
  );

  if (!rows.length) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center">
        <div className="text-sm font-semibold text-slate-800">{emptyTitle}</div>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">{emptySubtitle}</p>
      </div>
    );
  }

  return (
    <Box>
      {error ? (
        <Alert severity="error" sx={{ mb: 1.5, borderRadius: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      ) : null}

      <TableContainer
        component={Paper}
        elevation={0}
        sx={{
          border: '1px solid #e2e8f0',
          borderRadius: 2,
          overflowX: 'auto',
          maxWidth: '100%',
        }}
      >
        <Table
          size="small"
          sx={{
            minWidth: hideFieldColumn ? 1100 : 1280,
            tableLayout: 'fixed',
            '& .MuiTableCell-root': { verticalAlign: 'top' },
          }}
        >
          <TableHead>
            <TableRow sx={{ backgroundColor: '#f8fafc' }}>
              {!hideFieldColumn ? (
                <TableCell sx={{ ...cellSx, width: 160 }}>Field / Product</TableCell>
              ) : null}
              <TableCell sx={{ ...cellSx, width: 130 }}>Buyer</TableCell>
              <TableCell sx={{ ...cellSx, width: 115 }}>Harvest / ordered</TableCell>
              <TableCell sx={{ ...cellSx, width: 100 }}>Urgency</TableCell>
              <TableCell sx={{ ...cellSx, width: 90 }}>Shipping</TableCell>
              <TableCell sx={{ ...cellSx, width: 200 }}>Deliver to / Pickup</TableCell>
              <TableCell sx={{ ...cellSx, width: 70 }}>Area</TableCell>
              <TableCell sx={{ ...cellSx, width: 140 }}>Est vs Actual</TableCell>
              <TableCell sx={{ ...cellSx, width: 80 }}>Revenue</TableCell>
              <TableCell
                sx={{
                  ...cellSx,
                  width: 200,
                  position: 'sticky',
                  right: 0,
                  zIndex: 4,
                  backgroundColor: '#f8fafc',
                  boxShadow: '-10px 0 16px -12px rgba(15, 23, 42, 0.28)',
                  borderLeft: '1px solid #e2e8f0',
                }}
              >
                Status / actions
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((order) => {
              const { dateText, label } = harvestDateDisplay(order);
              const orderedAt = new Date(order.order_created_at || order.created_at);
              const urgency = getHarvestUrgency(order);
              const deliverable = getDeliverableHarvest(order);
              const delivery = isDeliveryMode(order);
              const shipLabel = shippingModeLabel(order);
              const shipTo = delivery
                ? (order.delivery_address || parseDeliveryAddressFromNotes(order.notes) || '—')
                : (order.location || field?.location || 'Field pickup');

              return (
                <TableRow
                  key={order.id}
                  hover
                  sx={{
                    '&:hover': { backgroundColor: '#f8fafc' },
                    borderBottom: '1px solid #f1f5f9',
                  }}
                >
                  {!hideFieldColumn ? (
                    <TableCell sx={{ py: 1.25, pr: 1 }}>
                      <Stack direction="row" spacing={1} alignItems="flex-start">
                        <Box
                          component="img"
                          src={orderProductIconSrc(order)}
                          alt=""
                          sx={{
                            width: 36,
                            height: 36,
                            borderRadius: 1.25,
                            objectFit: 'cover',
                            border: '1px solid #e2e8f0',
                            flexShrink: 0,
                          }}
                        />
                        <Box sx={{ minWidth: 0 }}>
                          <Typography
                            variant="body2"
                            sx={{
                              fontWeight: 600,
                              fontSize: '0.78rem',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                            title={order.field_name}
                          >
                            {order.field_name}
                          </Typography>
                          {order.is_past_season ? (
                            <Chip
                              size="small"
                              label={pastSeasonOrderLabel(order)}
                              sx={{
                                mt: 0.35,
                                height: 18,
                                bgcolor: '#f5f3ff',
                                color: '#6d28d9',
                                border: '1px solid #ddd6fe',
                                fontWeight: 700,
                                '& .MuiChip-label': { fontSize: '0.58rem', px: 0.6 },
                              }}
                            />
                          ) : (
                            <Box sx={{ mt: 0.35, maxWidth: '100%', overflow: 'hidden' }}>
                              <HarvestProgressBar
                                item={orderHarvestProgressItem(order)}
                                compact
                                showDate={false}
                                daysShort
                                label=""
                              />
                            </Box>
                          )}
                        </Box>
                      </Stack>
                    </TableCell>
                  ) : null}

                  <TableCell sx={{ py: 1.25 }}>
                    <Typography variant="body2" sx={{ fontWeight: 500, fontSize: '0.78rem', wordBreak: 'break-word' }}>
                      {order.buyer_name}
                    </Typography>
                    {order.buyer_email ? (
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ fontSize: '0.68rem', display: 'block', wordBreak: 'break-all', lineHeight: 1.3 }}
                      >
                        {order.buyer_email}
                      </Typography>
                    ) : null}
                  </TableCell>

                  <TableCell sx={{ py: 1.25 }}>
                    <Typography variant="body2" sx={{ fontWeight: 500, fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                      {dateText || '—'}
                    </Typography>
                    {label ? (
                      <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.65rem', display: 'block' }}>
                        {label}
                      </Typography>
                    ) : null}
                    <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.65rem', display: 'block' }}>
                      Ordered {Number.isNaN(orderedAt.getTime()) ? '—' : orderedAt.toLocaleDateString()}
                    </Typography>
                  </TableCell>

                  <TableCell sx={{ py: 1.25 }} onClick={(e) => e.stopPropagation()}>
                    <Tooltip title={urgency.label}>
                      <Chip
                        size="small"
                        label={urgency.shortLabel || urgency.label}
                        sx={{
                          ...urgencyChipSx(urgency.tone),
                          height: 'auto',
                          maxWidth: '100%',
                          '& .MuiChip-label': {
                            fontSize: '0.68rem',
                            px: 0.75,
                            py: 0.35,
                            whiteSpace: 'normal',
                            lineHeight: 1.2,
                          },
                        }}
                      />
                    </Tooltip>
                  </TableCell>

                  <TableCell sx={{ py: 1.25 }}>
                    <Chip
                      size="small"
                      icon={<LocalShipping sx={{ fontSize: '14px !important' }} />}
                      label={shipLabel}
                      sx={{
                        height: 24,
                        fontWeight: 700,
                        fontSize: '0.68rem',
                        bgcolor: delivery ? '#eff6ff' : '#f0fdf4',
                        color: delivery ? '#1d4ed8' : '#15803d',
                        border: delivery ? '1px solid #bfdbfe' : '1px solid #bbf7d0',
                        '& .MuiChip-icon': { color: 'inherit' },
                      }}
                    />
                  </TableCell>

                  <TableCell sx={{ py: 1.25 }}>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ fontWeight: 700, display: 'block', mb: 0.25, textTransform: 'uppercase', letterSpacing: 0.04 }}
                    >
                      {delivery ? 'Deliver to' : 'Pickup at'}
                    </Typography>
                    <Typography
                      variant="body2"
                      sx={{
                        fontSize: '0.75rem',
                        lineHeight: 1.4,
                        whiteSpace: 'normal',
                        wordBreak: 'break-word',
                        color: shipTo && shipTo !== '—' ? '#0f172a' : '#94a3b8',
                      }}
                    >
                      {shipTo}
                    </Typography>
                  </TableCell>

                  <TableCell sx={{ py: 1.25 }}>
                    <Typography variant="body2" sx={{ fontSize: '0.78rem', whiteSpace: 'nowrap', fontWeight: 600 }}>
                      {order.area_rented}
                    </Typography>
                  </TableCell>

                  <TableCell sx={{ py: 1.25 }} onClick={(e) => e.stopPropagation()}>
                    {deliverable.declared && deliverable.actualText ? (
                      <Box>
                        <Typography variant="body2" sx={{ fontWeight: 800, fontSize: '0.75rem', color: '#059669' }}>
                          Actual {deliverable.actualText}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.65rem', display: 'block' }}>
                          Est {deliverable.estimatedText || '—'}
                        </Typography>
                      </Box>
                    ) : (
                      <Box>
                        {deliverable.estimatedText ? (
                          <Typography variant="caption" sx={{ display: 'block', fontWeight: 600, color: '#475569', mb: 0.25 }}>
                            Est {deliverable.estimatedText}
                          </Typography>
                        ) : null}
                        <Button
                          size="small"
                          variant="text"
                          onClick={(e) => handleGoEnterHarvest(order, e)}
                          sx={{
                            p: 0,
                            minWidth: 0,
                            textTransform: 'none',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            color: '#b45309',
                            '&:hover': { backgroundColor: 'transparent', textDecoration: 'underline' },
                          }}
                        >
                          Enter harvest →
                        </Button>
                      </Box>
                    )}
                  </TableCell>

                  <TableCell sx={{ py: 1.25 }}>
                    <Typography variant="body2" sx={{ fontWeight: 700, color: '#059669', fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                      ${Number(order.total_cost).toFixed(2)}
                    </Typography>
                  </TableCell>

                  <TableCell
                    sx={{
                      py: 1,
                      position: 'sticky',
                      right: 0,
                      zIndex: 3,
                      backgroundColor: '#fff',
                      boxShadow: '-10px 0 16px -12px rgba(15, 23, 42, 0.28)',
                      borderLeft: '1px solid #e2e8f0',
                    }}
                  >
                    <Stack spacing={0.5}>
                      <FarmerOrderStatusSelect
                        order={order}
                        updatingStatus={updatingStatus}
                        onChange={handleStatusChange}
                      />
                      <Stack direction="row" alignItems="center" spacing={0.25} flexWrap="wrap" useFlexGap>
                        {order.field_id ? (
                          <Button
                            size="small"
                            startIcon={<LocationOn sx={{ fontSize: '0.85rem !important' }} />}
                            onClick={() => handleViewOnMap(order)}
                            sx={{
                              textTransform: 'none',
                              fontSize: '0.65rem',
                              fontWeight: 700,
                              color: '#1d4ed8',
                              px: 0.4,
                              py: 0,
                              minWidth: 0,
                              '& .MuiButton-startIcon': { mr: 0.35 },
                              '&:hover': { backgroundColor: '#eff6ff' },
                            }}
                          >
                            Map
                          </Button>
                        ) : null}
                        <Button
                          size="small"
                          startIcon={<Visibility sx={{ fontSize: '0.85rem !important' }} />}
                          onClick={() => handleViewDetails(order)}
                          sx={{
                            textTransform: 'none',
                            fontSize: '0.65rem',
                            fontWeight: 700,
                            color: '#059669',
                            px: 0.4,
                            py: 0,
                            minWidth: 0,
                            '& .MuiButton-startIcon': { mr: 0.35 },
                            '&:hover': { backgroundColor: '#ecfdf5' },
                          }}
                        >
                          Details
                        </Button>
                        {order.pending_refund_request_id ? (
                          <>
                            <Tooltip title="Approve refund">
                              <span>
                                <IconButton
                                  size="small"
                                  disabled={refundActionLoading || updatingStatus}
                                  onClick={() => handleApproveRefund(order.pending_refund_request_id)}
                                  sx={{ color: '#4CAF50', p: 0.25 }}
                                >
                                  <CheckCircle sx={{ fontSize: 15 }} />
                                </IconButton>
                              </span>
                            </Tooltip>
                            <Tooltip title="Decline refund">
                              <span>
                                <IconButton
                                  size="small"
                                  disabled={refundActionLoading || updatingStatus}
                                  onClick={() => handleRejectRefund(order.pending_refund_request_id)}
                                  sx={{ color: '#dc2626', p: 0.25 }}
                                >
                                  <HighlightOff sx={{ fontSize: 15 }} />
                                </IconButton>
                              </span>
                            </Tooltip>
                          </>
                        ) : null}
                      </Stack>
                    </Stack>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>

      {/* Order details */}
      <Dialog
        open={detailsOpen}
        onClose={() => setDetailsOpen(false)}
        maxWidth="md"
        fullWidth
        PaperProps={{ sx: { borderRadius: 3 } }}
      >
        <DialogTitle sx={{ borderBottom: '1px solid #e2e8f0', backgroundColor: '#f8fafc' }}>
          <Stack direction="row" alignItems="center" spacing={2}>
            <Avatar sx={{ backgroundColor: '#dbeafe', color: '#1d4ed8' }}>
              <Receipt />
            </Avatar>
            <Box>
              <Typography variant="h6" sx={{ fontWeight: 600 }}>
                Order Details
              </Typography>
              <Typography variant="body2" color="text.secondary">
                #{selectedOrder?.id}
              </Typography>
            </Box>
          </Stack>
        </DialogTitle>
        <DialogContent sx={{ p: 3 }}>
          {selectedOrder ? (
            <Stack spacing={2.5} sx={{ mt: 1 }}>
              <Paper
                elevation={0}
                sx={{
                  p: 2.5,
                  borderRadius: 2,
                  border: '2px solid #bfdbfe',
                  background: 'linear-gradient(135deg, #eff6ff 0%, #f8fafc 100%)',
                }}
              >
                <Typography variant="overline" sx={{ fontWeight: 700, color: '#1d4ed8', letterSpacing: 0.08 }}>
                  What you are fulfilling
                </Typography>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mt: 1.5 }} flexWrap="wrap">
                  <Box sx={{ minWidth: 120 }}>
                    <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, textTransform: 'uppercase' }}>
                      Area purchased
                    </Typography>
                    <Typography variant="h5" sx={{ fontWeight: 800 }}>
                      {selectedOrder.area_rented}
                    </Typography>
                  </Box>
                  <Divider orientation="vertical" flexItem sx={{ display: { xs: 'none', sm: 'block' } }} />
                  <Box sx={{ minWidth: 100 }}>
                    <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, textTransform: 'uppercase' }}>
                      Order total
                    </Typography>
                    <Typography variant="h5" sx={{ fontWeight: 800, color: '#059669' }}>
                      ${Number(selectedOrder.total_cost).toFixed(2)}
                    </Typography>
                  </Box>
                  <Divider orientation="vertical" flexItem sx={{ display: { xs: 'none', sm: 'block' } }} />
                  <Box sx={{ flex: 1, minWidth: 180 }}>
                    <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, textTransform: 'uppercase' }}>
                      Shipping
                    </Typography>
                    <Stack direction="row" alignItems="center" spacing={1} sx={{ mt: 0.25 }}>
                      <LocalShipping sx={{ fontSize: 22, color: '#1d4ed8' }} />
                      <Typography variant="body1" sx={{ fontWeight: 700, textTransform: 'capitalize' }}>
                        {shippingModeLabel(selectedOrder)}
                      </Typography>
                    </Stack>
                    {isDeliveryMode(selectedOrder) ? (
                      selectedOrder.delivery_address ? (
                        <Stack direction="row" alignItems="flex-start" spacing={1} sx={{ mt: 1 }}>
                          <LocationOn sx={{ fontSize: 22, color: '#1d4ed8', mt: 0.25 }} />
                          <Box>
                            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
                              Deliver to
                            </Typography>
                            <Typography variant="body1" sx={{ fontWeight: 600, wordBreak: 'break-word' }}>
                              {selectedOrder.delivery_address}
                            </Typography>
                          </Box>
                        </Stack>
                      ) : (
                        <Alert severity="info" icon={<LocationOn />} sx={{ mt: 1.5, borderRadius: 2 }}>
                          <AlertTitle sx={{ fontWeight: 700 }}>Delivery details</AlertTitle>
                          {selectedOrder.notes || 'No delivery address on file.'}
                        </Alert>
                      )
                    ) : (
                      <Stack direction="row" alignItems="flex-start" spacing={1} sx={{ mt: 1 }}>
                        <LocationOn sx={{ fontSize: 22, color: '#15803d', mt: 0.25 }} />
                        <Box>
                          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
                            Pickup location (field)
                          </Typography>
                          <Typography variant="body1" sx={{ fontWeight: 600, wordBreak: 'break-word' }}>
                            {selectedOrder.location || field?.location || '—'}
                          </Typography>
                        </Box>
                      </Stack>
                    )}
                    {formatShippingLeadAfterHarvest(getEstimatedDeliveryLeadDays(selectedOrder, 2)) ? (
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1, fontWeight: 600 }}>
                        Est. delivery: {formatShippingLeadAfterHarvest(getEstimatedDeliveryLeadDays(selectedOrder, 2))}
                      </Typography>
                    ) : null}
                  </Box>
                </Stack>
              </Paper>

              <Stack spacing={1}>
                <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#0f172a' }}>
                  Buyer & harvest
                </Typography>
                <Stack direction="row" justifyContent="space-between" gap={2} flexWrap="wrap">
                  <Box>
                    <Typography variant="caption" color="text.secondary">Buyer</Typography>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>{selectedOrder.buyer_name}</Typography>
                    {selectedOrder.buyer_email ? (
                      <Typography variant="caption" color="text.secondary">{selectedOrder.buyer_email}</Typography>
                    ) : null}
                  </Box>
                  <Box>
                    <Typography variant="caption" color="text.secondary">Harvest date</Typography>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {harvestDateDisplay(selectedOrder).dateText || '—'}
                    </Typography>
                  </Box>
                  <Box>
                    <Typography variant="caption" color="text.secondary">Status</Typography>
                    <Typography variant="body2" sx={{ fontWeight: 600, textTransform: 'capitalize' }}>
                      {selectedOrder.status}
                    </Typography>
                  </Box>
                </Stack>
              </Stack>
            </Stack>
          ) : null}
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, borderTop: '1px solid #e2e8f0' }}>
          <Button onClick={() => setDetailsOpen(false)} sx={{ textTransform: 'none', fontWeight: 600 }}>
            Close
          </Button>
        </DialogActions>
      </Dialog>

      {/* Complete harvest when marking completed */}
      <Dialog
        open={harvestCompleteOpen}
        onClose={() => !updatingStatus && setHarvestCompleteOpen(false)}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: { borderRadius: 3 } }}
      >
        <DialogTitle sx={{ fontWeight: 700 }}>Declare harvest</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Enter the total amount harvested for this field before completing the order.
          </Typography>
          {harvestFormError ? (
            <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }}>{harvestFormError}</Alert>
          ) : null}
          <Stack spacing={1.5}>
            <TextField
              label="Total harvest amount"
              value={harvestAmount}
              onChange={(e) => setHarvestAmount(e.target.value)}
              fullWidth
              size="small"
            />
            <TextField
              label="Unit"
              value={harvestUnit}
              onChange={(e) => setHarvestUnit(e.target.value)}
              fullWidth
              size="small"
            />
            <TextField
              label="Notes (optional)"
              value={harvestNote}
              onChange={(e) => setHarvestNote(e.target.value)}
              fullWidth
              size="small"
              multiline
              minRows={2}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button
            disabled={updatingStatus}
            onClick={() => setHarvestCompleteOpen(false)}
            sx={{ textTransform: 'none' }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            disabled={updatingStatus}
            onClick={submitHarvestComplete}
            sx={{ textTransform: 'none', fontWeight: 700, bgcolor: '#059669', '&:hover': { bgcolor: '#047857' } }}
          >
            Complete order
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
