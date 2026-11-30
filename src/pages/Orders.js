import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box,
  Container,
  Typography,
  Button,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  CircularProgress,
  Alert,
  Card,
  CardContent,
  Grid,
  Chip,
  TableContainer,
  Paper,
  IconButton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Avatar,
  Stack,
  Divider,
  LinearProgress,
  Tooltip,
  Badge,
  TextField,
} from '@mui/material';
import {
  ShoppingCart,
  Visibility,
  FilterList,
  Download,
  TrendingUp,
  Assessment,
  Schedule,
  CheckCircle,
  Pending,
  Error as ErrorIcon,
  MoreVert,
  Receipt,
  LocalShipping,
  Inventory2,

  LocationOn,
  Description,
  Close,
  Undo,
} from '@mui/icons-material';
import { orderService } from '../services/orders';
import { useAuth } from '../contexts/AuthContext';
import Loader from '../components/Common/Loader';
import ErrorMessage from '../components/Common/ErrorMessage';
import StatCard from '../components/Common/StatCard';
import { getProductIcon } from '../utils/productIcons';
import HarvestProgressBar from '../components/Common/HarvestProgressBar';
import fieldsService from '../services/fields';
import { mergeOrderWithFieldSafe, lockOrderHarvestDisplay } from '../utils/lockOrderHarvest';
import { isPastSeasonOrder, pastSeasonOrderLabel } from '../utils/pastSeasonOrder';
import { formatShippingLeadAfterHarvest, getEstimatedDeliveryLeadDays } from '../utils/fieldEstimatedDelivery';
import { downloadExcelWorkbook } from '../utils/excelExport';

const orderProductIconSrc = (order) =>
  getProductIcon(order.subcategory || order.crop_type || order.category);

const Orders = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [filter, setFilter] = useState('all');
  const [reportOpen, setReportOpen] = useState(false);
  const [refundDialogOpen, setRefundDialogOpen] = useState(false);
  const [refundTargetOrder, setRefundTargetOrder] = useState(null);
  const [refundReason, setRefundReason] = useState('');
  const [refundSubmitting, setRefundSubmitting] = useState(false);

  useEffect(() => {
    if (user) {
      loadOrders();
    } else {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run only when user is set
  }, [user]);

  const loadOrders = async () => {
    if (!user || !user.id) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);

      // Use buyer ID-based endpoint so orders are returned for the current user
      const [response, fieldsResponse] = await Promise.all([
        orderService.getBuyerOrdersWithFields(user.id),
        fieldsService.getAllForMap(),
      ]);
      const apiOrders = Array.isArray(response.data) ? response.data : [];
      const allFields = Array.isArray(fieldsResponse.data) ? fieldsResponse.data : [];
      const fieldById = new Map(allFields.map((f) => [String(f.id), f]));

      // Format API orders — harvest always locked to the order (never live field schedule).
      const formattedOrders = apiOrders.map(order => {
        const linkedField = fieldById.get(String(order.field_id)) || {};
        const harvestLocked = mergeOrderWithFieldSafe(order, linkedField);
        const row = {
        id: order.id,
        product_name: order.field_name || 'Unknown Field',
        buyer_name: user.name || 'You',
        area_rented: `${order.quantity || 0} m²`,
        total_cost: Number(order.total_price) || 0,
        status: order.status || 'pending',
        created_at: order.created_at,
        order_created_at: order.created_at,
        field_created_at:
          order.field_created_at ||
          order.fieldCreatedAt ||
          linkedField.created_at ||
          linkedField.createdAt ||
          null,
        farm_name: order.field_name || 'Unknown Field',
        crop_type: order.crop_type || linkedField.category || linkedField.subcategory || 'Mixed',
        subcategory: order.subcategory || order.sub_category || linkedField.subcategory || null,
        price_per_unit: Number(order.price_per_m2) || 0,
        location: order.location || linkedField.location || 'Unknown',
        farmer_name: order.farmer_name || 'Unknown Farmer',
        farmer_email: order.farmer_email || '',
        ...harvestLocked,
        payment_status: order.status === 'completed' ? 'paid' : 'pending',
        mode_of_shipping: order.mode_of_shipping || 'delivery',
        estimated_delivery_days: (() => {
          const raw = order.estimated_delivery_days ?? linkedField.estimated_delivery_days;
          if (raw == null || raw === '') return null;
          const n = parseInt(String(raw), 10);
          return Number.isFinite(n) && n >= 1 ? Math.min(n, 366) : null;
        })(),
        field_id: order.field_id,
        notes: order.notes || '',
        pending_refund_request_id: order.pending_refund_request_id || null,
        pending_refund_request_reason: order.pending_refund_request_reason || null,
        };
        return {
          ...row,
          is_past_season: isPastSeasonOrder(row),
        };
      });

      setOrders(formattedOrders);
    } catch (err) {
      console.error('Error loading orders:', err);
      setError('Failed to load orders. Please try again.');
      setOrders([]);
    } finally {
      setLoading(false);
    }
  };


  const handleViewDetails = (order) => {
    setSelectedOrder(order);
    setDetailsOpen(true);
  };

  const handleViewOnMap = (order) => {
    if (order.field_id) {
      // Navigate to correct dashboard based on user role
      const userRole = user?.user_type?.toLowerCase() || 'buyer';
      const path = userRole === 'farmer' ? '/farmer' : '/buyer';
      navigate(`${path}?field_id=${order.field_id}`);
    }
  };

  const openRefundDialog = (order) => {
    setRefundTargetOrder(order);
    setRefundReason('');
    setRefundDialogOpen(true);
    setError(null);
  };

  const submitRefundRequest = async () => {
    if (!refundTargetOrder?.id) return;
    setRefundSubmitting(true);
    setError(null);
    try {
      await orderService.createRefundRequest(refundTargetOrder.id, {
        reason: refundReason.trim() || undefined,
      });
      setRefundDialogOpen(false);
      setRefundTargetOrder(null);
      await loadOrders();
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Could not submit refund request');
    } finally {
      setRefundSubmitting(false);
    }
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'completed':
        return 'success';
      case 'confirmed':
      case 'active':
        return 'primary';
      case 'shipped':
        return 'info';
      case 'pending':
        return 'warning';
      case 'cancelled':
        return 'error';
      default:
        return 'default';
    }
  };

  const getStatusLabel = (status) => {
    const value = (status || '').toLowerCase();
    if (value === 'pending') return 'Awaiting Approval';
    if (value === 'active') return 'Active';
    if (value === 'shipped') return 'Shipped';
    if (value === 'completed') return 'Completed';
    if (value === 'cancelled') return 'Cancelled';
    return status || 'Awaiting Approval';
  };

  const handleReportClick = () => {
    setReportOpen(true);
  };

  const handleCloseReport = () => {
    setReportOpen(false);
  };

  const handleDownloadReceipt = (order) => {
    if (!order) return;

    const shippingMode = String(order.mode_of_shipping || '—').replace(/_/g, ' ');
    const estimatedDeliveryLead = formatShippingLeadAfterHarvest(getEstimatedDeliveryLeadDays(order, 2)) || '—';
    const orderDate = order.order_created_at || order.created_at || order.date;

    downloadExcelWorkbook({
      filename: `order-receipt-${order.id}.xls`,
      title: `Order Receipt #${order.id}`,
      subtitle: `Exported ${new Date().toLocaleString()}`,
      sections: [
        {
          title: 'Receipt Summary',
          rows: [
            ['Order ID', order.id],
            ['Status', getStatusLabel(order.status)],
            ['Order date', orderDate ? new Date(orderDate).toLocaleDateString() : '—'],
            ['Total cost', `$${Number(order.total_cost ?? order.cost ?? 0).toFixed(2)}`],
          ],
        },
        {
          title: 'Product Information',
          rows: [
            ['Product name', order.product_name || order.name || '—'],
            ['Area', `${order.area_rented || order.area || '—'}${(order.area_rented || order.area) ? 'm²' : ''}`],
            ['Price per m²', `$${(Number(order.price_per_unit) || (Number(order.cost) / (Number(order.area) || 1))).toFixed(2)}`],
            ['Harvest date', order.delivery_date ? new Date(order.delivery_date).toLocaleDateString() : '—'],
            ['Estimated delivery lead', estimatedDeliveryLead],
            ['Shipping method', shippingMode],
          ],
        },
        {
          title: 'Farmer Information',
          rows: [
            ['Farmer name', order.farmer_name || '—'],
            ['Farmer email', order.farmer_email || '—'],
            ['Farmer phone', order.farmer_phone || '—'],
            ['Farmer location', order.farmer_location || '—'],
          ],
        },
        {
          title: 'Additional Notes',
          rows: [
            ['Notes', order.notes || '—'],
          ],
        },
      ],
    });
  };

  const handleDownloadReport = (format = 'pdf') => {
    const reportData = {
      generatedAt: new Date().toLocaleString(),
      totalOrders: filteredOrders.length,
      totalSpent: filteredOrders.reduce((sum, o) => sum + (Number(o.total_cost) || 0), 0),
      orders: filteredOrders.map(order => ({
        id: order.id,
        product: order.product_name,
        area: order.area_rented,
        cost: order.total_cost,
        status: order.status,
        date: new Date(order.order_created_at || order.created_at).toLocaleDateString()
      }))
    };

    if (format === 'csv') {
      const headers = ['Order ID', 'Product Name', 'Area', 'Total Cost', 'Status', 'Date'];
      const rows = reportData.orders.map(o => [
        o.id,
        o.product,
        o.area,
        `$${Number(o.cost).toFixed(2)}`,
        o.status,
        o.date
      ]);

      const csvContent = [
        headers.join(','),
        ...rows.map(row => row.map(cell => `"${cell}"`).join(','))
      ].join('\n');

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      link.setAttribute('href', url);
      link.setAttribute('download', `my-orders-report-${new Date().toISOString().split('T')[0]}.csv`);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } else {
      const printWindow = window.open('', '_blank');
      const reportHTML = `
        <!DOCTYPE html>
        <html>
          <head>
            <title>My Orders Report</title>
            <style>
              body { font-family: Arial, sans-serif; padding: 20px; color: #333; }
              h1 { color: #1e293b; border-bottom: 2px solid #4caf50; padding-bottom: 10px; }
              h2 { color: #059669; margin-top: 30px; }
              .summary { display: grid; grid-template-columns: repeat(2, 1fr); gap: 15px; margin: 20px 0; }
              .summary-card { background: #f8fafc; padding: 15px; border-radius: 8px; text-align: center; border: 1px solid #e2e8f0; }
              .summary-value { font-size: 24px; font-weight: bold; color: #1e293b; margin-bottom: 5px; }
              .summary-label { font-size: 12px; color: #64748b; }
              table { width: 100%; border-collapse: collapse; margin-top: 20px; }
              th { background-color: #4caf50; color: white; padding: 12px; text-align: left; font-weight: bold; }
              td { padding: 10px; border-bottom: 1px solid #e2e8f0; }
              tr:nth-child(even) { background-color: #f8fafc; }
              .footer { margin-top: 30px; padding-top: 20px; border-top: 1px solid #e2e8f0; font-size: 12px; color: #64748b; text-align: center; }
              @media print { body { margin: 0; padding: 15px; } .no-print { display: none; } }
            </style>
          </head>
          <body>
            <h1>My Orders Report</h1>
            <p><strong>Generated:</strong> ${reportData.generatedAt}</p>
            <div class="summary">
              <div class="summary-card">
                <div class="summary-value">${reportData.totalOrders}</div>
                <div class="summary-label">Total Orders</div>
              </div>
              <div class="summary-card">
                <div class="summary-value">$${reportData.totalSpent.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                <div class="summary-label">Total Spent</div>
              </div>
            </div>
            <h2>Order History</h2>
            <table>
              <thead>
                <tr>
                  <th>Order ID</th>
                  <th>Product</th>
                  <th>Area</th>
                  <th>Cost</th>
                  <th>Status</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                ${reportData.orders.map(order => `
                  <tr>
                    <td>#${order.id}</td>
                    <td>${order.product}</td>
                    <td>${order.area}</td>
                    <td>$${Number(order.cost).toFixed(2)}</td>
                    <td>${order.status}</td>
                    <td>${order.date}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
            <div class="footer">
              <p>This report was generated on ${reportData.generatedAt}</p>
            </div>
            <script>
              window.onload = function() {
                window.print();
                window.onafterprint = function() {
                  window.close();
                };
              };
            </script>
          </body>
        </html>
      `;

      printWindow.document.write(reportHTML);
      printWindow.document.close();
    }
  };

  const filteredOrders = orders.filter(order => {
    if (filter === 'all') return true;
    return order.status === filter;
  });

  if (loading) return <Loader message="Loading your orders..." />;
  if (error) return <ErrorMessage message={error} onRetry={loadOrders} />;

  const totalSpent = orders.reduce((sum, order) => sum + (Number(order.total_cost) || 0), 0);
  const activeOrders = orders.filter(o => ['confirmed', 'active', 'pending', 'shipped'].includes(o.status)).length;
  const completedOrders = orders.filter(o => o.status === 'completed').length;
  const pendingOrders = orders.filter(o => o.status === 'pending').length;
  const completionRate = orders.length > 0 ? (completedOrders / orders.length) * 100 : 0;

  return (
    <Box sx={{
      minHeight: '100vh',
      backgroundColor: '#f8fafc',
      p: 3
    }}>
      {/* Header Section */}
      <Box sx={{
        maxWidth: '1400px',
        mx: 'auto',
        mb: 4
      }}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          justifyContent="space-between"
          sx={{ mb: 2.5, gap: { xs: 1.5, sm: 0 } }}
        >
          <Box>
            <Typography
              variant="h5"
              sx={{
                fontWeight: 700,
                color: '#1e293b',
                mb: 0.5,
                fontSize: '1.75rem'
              }}
            >
              Order Management
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.9rem' }}>
              Track and manage your agricultural orders and purchases
            </Typography>
          </Box>
        </Stack>

        {/* Stats Overview */}
        <div className="mb-3 grid max-w-[480px] grid-cols-2 gap-3 md:max-w-none md:grid-cols-4">
          <StatCard
            icon={<ShoppingCart sx={{ fontSize: 20 }} />}
            iconBg="#dbeafe"
            iconColor="#1d4ed8"
            value={orders.length}
            label="Total Orders"
          />
          <StatCard
            icon={<LocalShipping sx={{ fontSize: 20 }} />}
            iconBg="#dcfce7"
            iconColor="#059669"
            value={activeOrders}
            label="Active Orders"
          />
          <StatCard
            icon={<TrendingUp sx={{ fontSize: 20 }} />}
            iconBg="#fef3c7"
            iconColor="#d97706"
            value={`$${totalSpent.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            label="Total Spent"
          />
          <StatCard
            icon={<Assessment sx={{ fontSize: 20 }} />}
            iconBg="#f3e8ff"
            iconColor="#7c3aed"
            value={`${completionRate.toFixed(0)}%`}
            label="Completion Rate"
          />
        </div>

        {/* Filter Buttons */}
        <Paper
          elevation={0}
          sx={{
            p: 2,
            mb: 2,
            border: '1px solid #e2e8f0',
            borderRadius: 2,
            backgroundColor: 'white'
          }}
        >
          <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1.5 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 600, color: '#1e293b', fontSize: '1rem' }}>
              Filter Orders
            </Typography>
            <Badge badgeContent={filteredOrders.length} color="primary">
              <FilterList color="action" sx={{ fontSize: 20 }} />
            </Badge>
          </Stack>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            {[
              { key: 'all', label: 'All Orders', icon: <ShoppingCart /> },
              { key: 'pending', label: 'Pending', icon: <Schedule /> },
              { key: 'confirmed', label: 'Confirmed', icon: <CheckCircle /> },
              { key: 'active', label: 'Active', icon: <LocalShipping /> },
              { key: 'shipped', label: 'Shipped', icon: <Inventory2 /> },
              { key: 'completed', label: 'Completed', icon: <CheckCircle /> },
              { key: 'cancelled', label: 'Cancelled', icon: <ErrorIcon /> }
            ].map((status) => (
              <Button
                key={status.key}
                variant={filter === status.key ? 'contained' : 'outlined'}
                size="medium"
                onClick={() => setFilter(status.key)}
                startIcon={status.icon}
                sx={{
                  borderRadius: 2,
                  px: 2,
                  py: 1,
                  ...(filter === status.key && {
                    backgroundColor: '#4caf50',
                    color: 'white',
                  })
                }}
              >
                {status.label}
              </Button>
            ))}
          </Stack>
        </Paper>

        {/* Orders Table */}
        <Paper
          elevation={0}
          sx={{
            border: '1px solid #e2e8f0',
            borderRadius: 2,
            backgroundColor: 'white',
            overflow: 'hidden'
          }}
        >
          <Box sx={{ p: 2, borderBottom: '1px solid #e2e8f0' }}>
            <Stack direction="row" alignItems="center" justifyContent="space-between">
              <Box>
                <Typography variant="subtitle1" sx={{ fontWeight: 600, color: '#1e293b', fontSize: '1rem' }}>
                  Order History
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.8rem' }}>
                  {filteredOrders.length} {filter === 'all' ? 'total' : filter} orders
                </Typography>
              </Box>
              <Button
                variant="outlined"
                onClick={handleReportClick}
                startIcon={<Download sx={{ fontSize: 18 }} />}
                sx={{ borderRadius: 2, px: 2, py: 1, fontSize: '0.8rem' }}
              >
                Export
              </Button>
            </Stack>

            <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: 'block' }}>
              Orders are <strong>confirmed automatically</strong> when you rent — payment is deducted and the farmer is paid right away. After harvest, your <strong>actual share (kg)</strong> appears on the map resource bar with <strong>+/- vs estimate</strong>.{' '}
              <span style={{ color: '#0f172a', fontWeight: 500 }}>
                Use <strong>Request refund</strong> on <strong>Active</strong>, <strong>Shipped</strong>, or <strong>Completed</strong> orders; the farmer must approve before coins are returned.
              </span>
            </Typography>
          </Box>

          {filteredOrders.length === 0 ? (
            <Box sx={{ textAlign: 'center', py: 6 }}>
              <ShoppingCart sx={{ fontSize: 48, color: '#cbd5e1', mb: 1.5 }} />
              <Typography variant="subtitle1" color="text.secondary" gutterBottom sx={{ fontSize: '1rem' }}>
                {filter === 'all' ? 'No orders yet' : `No ${filter} orders found`}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.85rem' }}>
                {filter === 'all' ? 'Start shopping in the marketplace!' : 'Try adjusting your filter criteria'}
              </Typography>
            </Box>
          ) : (
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow sx={{ backgroundColor: '#f8fafc' }}>

                    <TableCell sx={{ fontWeight: 600, color: '#475569', fontSize: '0.8rem', py: 1.5 }}>Product</TableCell>
                    <TableCell sx={{ fontWeight: 600, color: '#475569', fontSize: '0.8rem', py: 1.5 }}>Area</TableCell>
                    <TableCell sx={{ fontWeight: 600, color: '#475569', fontSize: '0.8rem', py: 1.5 }}>Total Cost</TableCell>
                    <TableCell sx={{ fontWeight: 600, color: '#475569', fontSize: '0.8rem', py: 1.5 }}>Status</TableCell>
                    <TableCell sx={{ fontWeight: 600, color: '#475569', fontSize: '0.8rem', py: 1.5 }}>Date</TableCell>
                    <TableCell sx={{ fontWeight: 600, color: '#475569', fontSize: '0.8rem', py: 1.5 }}>Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {filteredOrders.map((order, index) => (
                    <TableRow
                      key={order.id}
                      onClick={() => handleViewOnMap(order)}
                      sx={{
                        cursor: order.field_id ? 'pointer' : 'default',
                        '&:hover': { backgroundColor: '#f8fafc' },
                        borderBottom: index === filteredOrders.length - 1 ? 'none' : '1px solid #e2e8f0'
                      }}
                    >

                      <TableCell sx={{ py: 1.5 }}>
                        <Stack direction="row" alignItems="center" spacing={1.5}>
                          <Box
                            component="img"
                            src={orderProductIconSrc(order)}
                            alt={order.product_name || order.name}
                            sx={{
                              width: 40,
                              height: 40,
                              borderRadius: 1.5,
                              objectFit: 'cover',
                              border: '1px solid #e2e8f0'
                            }}
                          />
                          <Box sx={{ minWidth: 0, flex: 1 }}>
                            <Typography variant="body2" sx={{ fontWeight: 600, fontSize: '0.8rem', mb: 0.75 }}>
                              {order.product_name || order.name}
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
                            ) : null}
                            {order.is_past_season ? (
                              <Typography variant="caption" sx={{ color: '#7c3aed', fontWeight: 600, display: 'block', mt: 0.25 }}>
                                Season closed
                              </Typography>
                            ) : (
                              <HarvestProgressBar item={lockOrderHarvestDisplay(order)} compact showDate={false} daysShort />
                            )}
                          </Box>
                        </Stack>
                      </TableCell>
                      <TableCell sx={{ py: 1.5 }}>
                        <Typography variant="body2" sx={{ fontSize: '0.8rem' }}>
                          {order.area_rented || order.area}m²
                        </Typography>
                      </TableCell>
                      <TableCell sx={{ py: 1.5 }}>
                        <Typography variant="body2" sx={{ fontWeight: 600, color: '#059669', fontSize: '0.8rem' }}>
                          ${Number(order.total_cost ?? order.cost ?? 0).toFixed(2)}
                        </Typography>
                      </TableCell>
                      <TableCell sx={{ py: 1.5 }}>
                        <Chip
                          label={getStatusLabel(order.status)}
                          color={getStatusColor(order.status)}
                          size="small"
                          sx={{
                            fontWeight: 500,
                            borderRadius: 1.5,
                            fontSize: '0.7rem',
                            height: 24,
                            ...(['completed', 'active', 'confirmed', 'shipped'].includes(order.status) && {
                              color: '#ffffff'
                            })
                          }}
                        />
                      </TableCell>
                      <TableCell sx={{ py: 1.5 }}>
                        <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.8rem' }}>
                          {new Date(order.order_created_at || order.created_at || order.date).toLocaleDateString()}
                        </Typography>
                      </TableCell>
                      <TableCell sx={{ py: 1.5 }} onClick={(e) => e.stopPropagation()}>
                        <Stack direction="row" spacing={0.5}>
                          {order.field_id && (
                            <Tooltip title="View on Map">
                              <IconButton
                                size="small"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleViewOnMap(order);
                                }}
                                sx={{
                                  color: '#1d4ed8',
                                  '&:hover': { backgroundColor: '#dbeafe' },
                                  p: 0.5
                                }}
                              >
                                <LocationOn sx={{ fontSize: 16 }} />
                              </IconButton>
                            </Tooltip>
                          )}
                          <Tooltip title="View Details">
                            <IconButton
                              size="small"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleViewDetails(order);
                              }}
                              sx={{
                                color: '#059669',
                                '&:hover': { backgroundColor: '#dcfce7' },
                                p: 0.5
                              }}
                            >
                              <Visibility sx={{ fontSize: 16 }} />
                            </IconButton>
                          </Tooltip>
                          {order.status !== 'cancelled' && (
                            <>
                              {order.pending_refund_request_id ? (
                                <Tooltip title="Refund request pending farmer approval">
                                  <Chip
                                    size="small"
                                    label="Refund requested"
                                    color="warning"
                                    variant="outlined"
                                    sx={{ height: 26, fontSize: '0.65rem', maxWidth: 120 }}
                                  />
                                </Tooltip>
                              ) : ['active', 'shipped', 'completed'].includes(order.status) ? (
                                <Tooltip title="Request a refund (farmer must approve). Only available after the farmer has accepted the order.">
                                  <IconButton
                                    size="small"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openRefundDialog(order);
                                    }}
                                    sx={{
                                      color: '#b45309',
                                      '&:hover': { backgroundColor: '#fffbeb' },
                                      p: 0.5,
                                    }}
                                  >
                                    <Undo sx={{ fontSize: 16 }} />
                                  </IconButton>
                                </Tooltip>
                              ) : null}
                            </>
                          )}
                        </Stack>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Paper>
      </Box>

      {/* Order Details Dialog */}
      <Dialog
        open={detailsOpen}
        onClose={() => setDetailsOpen(false)}
        maxWidth="md"
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: 3,
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)'
          }
        }}
      >
        <DialogTitle sx={{
          borderBottom: '1px solid #e2e8f0',
          backgroundColor: '#f8fafc'
        }}>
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
          {selectedOrder && (
            <Grid container spacing={3}>
              <Grid item xs={12} md={6}>
                <Paper
                  elevation={0}
                  sx={{
                    p: 3,
                    border: '1px solid #e2e8f0',
                    borderRadius: 2,
                    backgroundColor: '#f8fafc',
                    height: '100%',
                    minHeight: 280,
                    display: 'flex',
                    flexDirection: 'column'
                  }}
                >
                  <Stack direction="row" alignItems="center" spacing={2} sx={{ mb: 2 }}>
                    <Box
                      component="img"
                      src={orderProductIconSrc(selectedOrder)}
                      alt={selectedOrder.product_name || selectedOrder.name}
                      sx={{
                        width: 56,
                        height: 56,
                        borderRadius: 2,
                        objectFit: 'cover',
                        border: '1px solid #e2e8f0'
                      }}
                    />
                    <Typography variant="h6" sx={{ fontWeight: 600, color: '#1e293b' }}>
                      Product Information
                    </Typography>
                  </Stack>
                  <Divider sx={{ mb: 2 }} />
                  <Stack spacing={1.5} sx={{ flex: 1 }}>
                    <Box>
                      <Typography variant="caption" color="text.secondary" sx={{ textTransform: 'uppercase', fontWeight: 600 }}>
                        Product Name
                      </Typography>
                      <Typography variant="body1" sx={{ fontWeight: 500 }}>
                        {selectedOrder.product_name || selectedOrder.name}
                      </Typography>
                      {selectedOrder.is_past_season ? (
                        <Chip
                          size="small"
                          label={pastSeasonOrderLabel(selectedOrder)}
                          sx={{
                            mt: 0.75,
                            height: 22,
                            bgcolor: '#f5f3ff',
                            color: '#6d28d9',
                            border: '1px solid #ddd6fe',
                            fontWeight: 700,
                          }}
                        />
                      ) : null}
                      {selectedOrder.is_past_season ? (
                        <Typography variant="caption" sx={{ color: '#7c3aed', fontWeight: 600, display: 'block', mt: 0.75 }}>
                          Past season rental — harvest date stays on this order. Relisted field dates do not apply.
                        </Typography>
                      ) : null}
                    </Box>
                    <Box>
                      <Typography variant="caption" color="text.secondary" sx={{ textTransform: 'uppercase', fontWeight: 600 }}>
                        Area
                      </Typography>
                      <Typography variant="body1" sx={{ fontWeight: 500 }}>
                        {selectedOrder.area_rented || selectedOrder.area}m²
                      </Typography>
                    </Box>
                    <Box>
                      <Typography variant="caption" color="text.secondary" sx={{ textTransform: 'uppercase', fontWeight: 600 }}>
                        Price per m²
                      </Typography>
                      <Typography variant="body1" sx={{ fontWeight: 500, color: '#059669' }}>
                        ${(Number(selectedOrder.price_per_unit) || (Number(selectedOrder.cost) / (Number(selectedOrder.area) || 1))).toFixed(2)}
                      </Typography>
                    </Box>
                    <Box>
                      <HarvestProgressBar item={lockOrderHarvestDisplay(selectedOrder)} />
                    </Box>
                  </Stack>
                </Paper>
              </Grid>
              <Grid item xs={12} md={6}>
                <Paper
                  elevation={0}
                  sx={{
                    p: 3,
                    border: '1px solid #e2e8f0',
                    borderRadius: 2,
                    backgroundColor: '#f8fafc',
                    height: '100%',
                    minHeight: 280,
                    display: 'flex',
                    flexDirection: 'column'
                  }}
                >
                  <Stack direction="row" alignItems="center" spacing={2} sx={{ mb: 2 }}>
                    <Avatar sx={{ backgroundColor: '#fef3c7', color: '#d97706', width: 40, height: 40 }}>
                      <Assessment />
                    </Avatar>
                    <Typography variant="h6" sx={{ fontWeight: 600, color: '#1e293b' }}>
                      Order Information
                    </Typography>
                  </Stack>
                  <Divider sx={{ mb: 2 }} />
                  <Stack spacing={1.5} sx={{ flex: 1 }}>
                    <Box>
                      <Typography variant="caption" color="text.secondary" sx={{ textTransform: 'uppercase', fontWeight: 600 }}>
                        Status
                      </Typography>
                      <Box sx={{ mt: 0.5 }}>
                        <Chip
                          label={getStatusLabel(selectedOrder.status)}
                          color={getStatusColor(selectedOrder.status)}
                          size="small"
                          sx={{
                            fontWeight: 500,
                            borderRadius: 2,
                            ...(['completed', 'active', 'confirmed', 'shipped'].includes(selectedOrder.status) && {
                              color: '#ffffff'
                            })
                          }}
                        />
                      </Box>
                    </Box>
                    <Box>
                      <Typography variant="caption" color="text.secondary" sx={{ textTransform: 'uppercase', fontWeight: 600 }}>
                        Total Cost
                      </Typography>
                      <Typography variant="h6" sx={{ fontWeight: 700, color: '#059669' }}>
                        ${Number(selectedOrder.total_cost ?? selectedOrder.cost ?? 0).toFixed(2)}
                      </Typography>
                    </Box>
                    <Box>
                      <Typography variant="caption" color="text.secondary" sx={{ textTransform: 'uppercase', fontWeight: 600 }}>
                        Order Date
                      </Typography>
                      <Typography variant="body1" sx={{ fontWeight: 500 }}>
                        {new Date(selectedOrder.order_created_at || selectedOrder.created_at || selectedOrder.date).toLocaleDateString()}
                      </Typography>
                    </Box>
                  </Stack>
                </Paper>
              </Grid>
              {selectedOrder.notes && (
                <Grid item xs={12}>
                  <Paper
                    elevation={0}
                    sx={{
                      p: 3,
                      border: '1px solid #e2e8f0',
                      borderRadius: 2,
                      backgroundColor: '#f8fafc'
                    }}
                  >
                    <Typography variant="h6" sx={{ fontWeight: 600, color: '#1e293b', mb: 2 }}>
                      Additional Notes
                    </Typography>
                    <Typography variant="body1">{selectedOrder.notes}</Typography>
                  </Paper>
                </Grid>
              )}
              {selectedOrder.farmer_name && (
                <Grid item xs={12}>
                  <Paper
                    elevation={0}
                    sx={{
                      p: 3,
                      border: '1px solid #e2e8f0',
                      borderRadius: 2,
                      backgroundColor: '#f8fafc'
                    }}
                  >
                    <Typography variant="h6" sx={{ fontWeight: 600, color: '#1e293b', mb: 2 }}>
                      Farmer Information
                    </Typography>
                    <Typography variant="body1">{selectedOrder.farmer_name}</Typography>
                    <Typography variant="body1">{selectedOrder.farmer_email}</Typography>
                    <Typography variant="body1">{selectedOrder.farmer_phone}</Typography>
                    <Typography variant="body1">{selectedOrder.crop_type} farming</Typography>
                    <Typography variant="body1">{selectedOrder.farmer_location}</Typography>

                  
                  </Paper>
                </Grid>
              )}
            </Grid>
          )}
        </DialogContent>
        <DialogActions sx={{
          p: 3,
          borderTop: '1px solid #e2e8f0',
          backgroundColor: '#f8fafc'
        }}>
          <Button
            onClick={() => setDetailsOpen(false)}
            sx={{ borderRadius: 2 }}
          >
            Close
          </Button>
          <Button
            variant="contained"
            onClick={() => handleDownloadReceipt(selectedOrder)}
            startIcon={<Download />}
            sx={{
              backgroundColor: '#4CAF50',
              '&:hover': { backgroundColor: '#4CAF50' },
              borderRadius: 2,
              px: 3
            }}
          >
            Download Receipt
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={refundDialogOpen} onClose={() => !refundSubmitting && setRefundDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Request refund</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            For orders still <strong>pending</strong> approval, you do not need this — if the farmer declines, coins refund automatically. Use this only for <strong>Active</strong> or <strong>Completed</strong> orders: the farmer must approve; if they do, your coins are returned and the order is cancelled.
          </Typography>
          {refundTargetOrder && (
            <Typography variant="subtitle2" sx={{ mb: 1 }}>
              {refundTargetOrder.product_name} · #{refundTargetOrder.id}
            </Typography>
          )}
          <TextField
            label="Message to the farmer (optional)"
            fullWidth
            multiline
            minRows={2}
            value={refundReason}
            onChange={(e) => setRefundReason(e.target.value)}
            placeholder="Brief reason for your refund request"
            sx={{ mt: 1 }}
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setRefundDialogOpen(false)} disabled={refundSubmitting}>
            Back
          </Button>
          <Button variant="contained" onClick={submitRefundRequest} disabled={refundSubmitting} color="warning">
            {refundSubmitting ? 'Sending…' : 'Submit request'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Report Dialog */}
      <Dialog
        open={reportOpen}
        onClose={handleCloseReport}
        maxWidth="md"
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: 3,
            maxHeight: '90vh'
          }
        }}
      >
        <DialogTitle sx={{ pb: 1 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Box>
              <Typography variant="h5" sx={{ fontWeight: 700, color: '#1e293b' }}>
                My Orders Report
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Overview of {filter === 'all' ? 'all' : filter} orders
              </Typography>
            </Box>
            <IconButton onClick={handleCloseReport} sx={{ color: '#64748b' }}>
              <Close />
            </IconButton>
          </Stack>
        </DialogTitle>
        <DialogContent>
          <Box>
            {/* Summary Statistics */}
            <Grid container spacing={2} sx={{ mb: 3 }}>
              <Grid item xs={12} sm={6}>
                <Paper sx={{ p: 2, backgroundColor: '#f8fafc', borderRadius: 2, textAlign: 'center' }}>
                  <Typography variant="h4" sx={{ fontWeight: 700, color: '#1e293b', mb: 0.5 }}>
                    {filteredOrders.length}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Total Orders
                  </Typography>
                </Paper>
              </Grid>
              <Grid item xs={12} sm={6}>
                <Paper sx={{ p: 2, backgroundColor: '#f0fdf4', borderRadius: 2, textAlign: 'center' }}>
                  <Typography variant="h4" sx={{ fontWeight: 700, color: '#059669', mb: 0.5 }}>
                    ${filteredOrders.reduce((sum, o) => sum + (Number(o.total_cost) || 0), 0).toFixed(2)}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Total Spent
                  </Typography>
                </Paper>
              </Grid>
            </Grid>

            {/* Orders Summary Table */}
            <Paper sx={{ p: 2, backgroundColor: '#f8fafc', borderRadius: 2 }}>
              <Typography variant="h6" sx={{ fontWeight: 600, mb: 2, color: '#1e293b' }}>
                Orders List
              </Typography>
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 700 }}>Order ID</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Product</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Area</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Cost</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {filteredOrders.map((order) => (
                      <TableRow key={order.id}>
                        <TableCell>#{order.id}</TableCell>
                        <TableCell>{order.product_name}</TableCell>
                        <TableCell>{order.area_rented}</TableCell>
                        <TableCell>${Number(order.total_cost).toFixed(2)}</TableCell>
                        <TableCell>
                          <Chip
                            label={order.status}
                            color={getStatusColor(order.status)}
                            size="small"
                            sx={{ fontWeight: 600, height: 24 }}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </Paper>

            <Typography variant="caption" color="text.secondary" sx={{ mt: 2, display: 'block' }}>
              Report generated on {new Date().toLocaleString()}
            </Typography>
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 2, pt: 1, gap: 1 }}>
          <Button
            onClick={() => handleDownloadReport('csv')}
            variant="outlined"
            startIcon={<Download />}
            sx={{ borderRadius: 1.5 }}
          >
            Download CSV
          </Button>
          <Button
            onClick={() => handleDownloadReport('pdf')}
            variant="outlined"
            startIcon={<Description />}
            sx={{ borderRadius: 1.5 }}
          >
            Download PDF
          </Button>
          <Button onClick={handleCloseReport} variant="contained" sx={{ borderRadius: 1.5, bgcolor: '#4CAF50', color: '#ffffff', '&:hover': { bgcolor: '#4CAF50' } }}>
            Close
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default Orders;
