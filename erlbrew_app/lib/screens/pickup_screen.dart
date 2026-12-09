import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../models/app_models.dart';
import '../services/pos_api_service.dart';
import '../state/app_state.dart';
import '../theme/app_theme.dart';
import '../widgets/empty_state.dart';
import '../widgets/fade_slide_in.dart';
import '../widgets/motion.dart';
import '../widgets/pulse.dart';
import '../widgets/shimmer.dart';
import 'order_sheet.dart';

/// Pickup history + live order tracking.
///
/// The order list is a shared, kept-alive provider slice: it survives tab
/// switches (no refetch, no skeleton) and paints from the local cache on a
/// cold start, refreshing in place.
class PickupScreen extends ConsumerStatefulWidget {
  const PickupScreen({super.key});

  @override
  ConsumerState<PickupScreen> createState() => _PickupScreenState();
}

class _PickupScreenState extends ConsumerState<PickupScreen> {
  Future<void> _refreshOrders() =>
      ref.read(pickupOrdersProvider.notifier).refreshNow();

  static const List<String> _monthLabels = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];

  /// "Nov 5, 2026 · 2:45 PM" — friendly timestamp for order cards.
  String _formatPlacedAt(DateTime d) {
    final hour12 = d.hour % 12 == 0 ? 12 : d.hour % 12;
    final ampm = d.hour < 12 ? 'AM' : 'PM';
    final mm = d.minute.toString().padLeft(2, '0');
    return '${_monthLabels[d.month - 1]} ${d.day}, ${d.year} · $hour12:$mm $ampm';
  }

  String _formatTotal(double total) {
    if (total == total.roundToDouble()) return total.toInt().toString();
    return total.toStringAsFixed(2);
  }

  String _itemSummary(Map<String, dynamic> order) {
    final items = order['items'];
    if (items is List && items.isNotEmpty) {
      return items.map((item) {
        if (item is! Map) return 'Menu item';
        final quantity = item['qty'] ?? item['quantity'] ?? 1;
        final name = item['name'] ??
            item['menu_item_name'] ??
            item['menu_item_id'] ??
            'Menu item';
        return '${quantity}x $name';
      }).join(', ');
    }
    return 'Order details unavailable';
  }

  PickupPaymentMethod _paymentMethod(dynamic value) {
    return value?.toString().toLowerCase() == 'qrph'
        ? PickupPaymentMethod.qrph
        : PickupPaymentMethod.gcash;
  }

  PickupStatus _statusFromServer(String status) {
    switch (status) {
      case 'completed':
        return PickupStatus.completed;
      case 'ready':
        return PickupStatus.ready;
      case 'preparing':
        return PickupStatus.preparing;
      case 'refunded':
      case 'voided':
        return PickupStatus.cancelled;
      default:
        return PickupStatus.pending;
    }
  }

  String _statusLabel(PickupStatus s) {
    switch (s) {
      case PickupStatus.pending:
        return 'Payment Pending';
      case PickupStatus.preparing:
        return 'Preparing';
      case PickupStatus.ready:
        return 'Ready for Pickup';
      case PickupStatus.completed:
        return 'Completed';
      case PickupStatus.cancelled:
        return 'Payment Cancelled';
    }
  }

  Color _statusColor(PickupStatus s, BuildContext context) {
    final palette = context.palette;
    switch (s) {
      case PickupStatus.pending:
        return palette.accentStrong;
      case PickupStatus.preparing:
        return palette.accentStrong;
      case PickupStatus.ready:
        return palette.positive;
      case PickupStatus.completed:
        return palette.mutedInk;
      case PickupStatus.cancelled:
        return palette.negative;
    }
  }

  void _openNewOrder() async {
    final order = await showNewOrderSheet(context);
    if (order != null && mounted) unawaited(_refreshOrders());
  }

  @override
  Widget build(BuildContext context) {
    final customer = PosApiService.instance.currentCustomer;
    final async = ref.watch(pickupOrdersProvider);
    final orders = async.value;

    Widget body;
    if (customer == null) {
      body = const Center(child: Text('Sign in to view your pickup orders.'));
    } else if (orders == null) {
      // Only a genuine first load (no cached list) shows the shimmer.
      body = async.hasError
          ? _PickupError(onRetry: _refreshOrders)
          : ListView(
              padding: const EdgeInsets.all(20),
              physics: const AlwaysScrollableScrollPhysics(),
              children: const [
                SkeletonTileList(count: 5, trailingPill: true),
              ],
            );
    } else {
      body = RefreshIndicator(
        onRefresh: _refreshOrders,
        child: ContentCrossfade(
          child: orders.isEmpty
              ? ListView(
                  key: const ValueKey('pickup-empty'),
                  physics: const AlwaysScrollableScrollPhysics(),
                  children: [
                    const SizedBox(height: 80),
                    EmptyState(
                      icon: Icons.coffee_outlined,
                      title: 'No pickup orders yet',
                      subtitle: 'Start an order and track it here',
                      action: TextButton.icon(
                        onPressed: _openNewOrder,
                        icon: const Icon(Icons.add),
                        label: const Text('Start an order'),
                      ),
                    ),
                  ],
                )
              : ListView.builder(
                  key: ValueKey('pickup-${orders.length}'),
                  padding: const EdgeInsets.all(20),
                  // Rebuilds only visible rows — the list never builds all 20
                  // cards (each with its own Pulse animation) up front.
                  itemCount: orders.length,
                  itemBuilder: (context, index) {
                    final o = orders[index];
                    return RepaintBoundary(
                      child: _PickupCard(
                        key: ValueKey(o['id'] ?? index),
                        index: index,
                        order: PickupOrder(
                          id: o['id']?.toString().substring(0, 8) ?? '',
                          customerName: o['customer_name'] ?? '',
                          itemSummary: _itemSummary(o),
                          placedAt: o['created_at'] != null
                              ? DateTime.tryParse(o['created_at'].toString()) ??
                                  DateTime.now()
                              : DateTime.now(),
                          paymentMethod: _paymentMethod(
                            o['pay_method'] ?? o['payment_method'],
                          ),
                          total: (o['total'] as num?)?.toDouble() ?? 0,
                          status: _statusFromServer(o['status'] ?? ''),
                        ),
                        placedAtLabel: o['created_at'] != null
                            ? _formatPlacedAt(
                                DateTime.tryParse(o['created_at'].toString()) ??
                                    DateTime.now(),
                              )
                            : _formatPlacedAt(DateTime.now()),
                        totalLabel: _formatTotal(
                          (o['total'] as num?)?.toDouble() ?? 0,
                        ),
                        statusLabel: _statusLabel(
                          _statusFromServer(o['status'] ?? ''),
                        ),
                        statusColor: _statusColor(
                          _statusFromServer(o['status'] ?? ''),
                          context,
                        ),
                      ),
                    );
                  },
                ),
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(title: const Text('Pickup')),
      floatingActionButton: FloatingActionButton.extended(
        heroTag: 'pickup-new-order',
        onPressed: _openNewOrder,
        backgroundColor: Theme.of(context).colorScheme.primary,
        icon: const Icon(Icons.add),
        label: const Text('New Order'),
      ),
      body: body,
    );
  }
}

/// One order card. Extracted from the list builder so the (stateful, pulsing)
/// status pill only repaints its own row.
class _PickupCard extends StatefulWidget {
  const _PickupCard({
    super.key,
    required this.index,
    required this.order,
    required this.placedAtLabel,
    required this.totalLabel,
    required this.statusLabel,
    required this.statusColor,
  });

  final int index;
  final PickupOrder order;
  final String placedAtLabel;
  final String totalLabel;
  final String statusLabel;
  final Color statusColor;

  @override
  State<_PickupCard> createState() => _PickupCardState();
}

class _PickupCardState extends State<_PickupCard> {
  late PickupStatus _status = widget.order.status;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final order = widget.order;
    return FadeSlideIn(
      delay: fadeStagger(widget.index),
      child: Card(
        margin: const EdgeInsets.only(bottom: 14),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    width: 36,
                    height: 36,
                    decoration: BoxDecoration(
                      color: palette.accentSoft,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    alignment: Alignment.center,
                    child: Icon(
                      Icons.receipt_long,
                      size: 18,
                      color: Theme.of(context).colorScheme.primary,
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      order.itemSummary,
                      style: const TextStyle(
                        fontWeight: FontWeight.w700,
                        height: 1.3,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Pulse(
                    active: _status == PickupStatus.ready,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: widget.statusColor.withValues(alpha: 0.15),
                        borderRadius: BorderRadius.circular(20),
                      ),
                      child: Text(
                        widget.statusLabel,
                        style: TextStyle(
                          color: widget.statusColor,
                          fontWeight: FontWeight.w600,
                          fontSize: 12,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Text(
                'Placed ${widget.placedAtLabel}'
                '${order.total != null && order.total! > 0 ? ' · ₱${widget.totalLabel}' : ''}',
                style: TextStyle(
                  color: palette.mutedInk,
                  fontSize: 12.5,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                'Payment: ${order.paymentMethod == PickupPaymentMethod.gcash ? 'GCash' : 'QRPh'}'
                '${order.paymentStatus == PickupPaymentStatus.pending ? ' · Awaiting confirmation' : ''}'
                '${order.paymentStatus == PickupPaymentStatus.failed ? ' · Failed' : ''}'
                '${order.paymentStatus == PickupPaymentStatus.cancelled ? ' · Cancelled' : ''}',
                style: TextStyle(
                  color: Theme.of(context).colorScheme.primary,
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                ),
              ),
              if (_status == PickupStatus.pending) ...[
                const SizedBox(height: 12),
                Text(
                  'Complete payment in the checkout window. We will start preparing your order after PayMongo confirms it.',
                  style: TextStyle(
                    color: palette.mutedInk,
                    fontSize: 12,
                  ),
                ),
              ] else if (_status != PickupStatus.completed &&
                  _status != PickupStatus.cancelled) ...[
                const SizedBox(height: 12),
                SizedBox(
                  width: double.infinity,
                  child: OutlinedButton(
                    onPressed: () {
                      setState(() {
                        _status = _status == PickupStatus.preparing
                            ? PickupStatus.ready
                            : PickupStatus.completed;
                      });
                    },
                    child: Text(
                      _status == PickupStatus.preparing
                          ? 'Simulate: Mark Ready'
                          : "I've Picked This Up",
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _PickupError extends StatelessWidget {
  final Future<void> Function() onRetry;

  const _PickupError({required this.onRetry});

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              Icons.cloud_off_outlined,
              size: 42,
              color: Theme.of(context).colorScheme.onSurfaceVariant,
            ),
            const SizedBox(height: 12),
            Text(
              'We could not load your pickup orders.',
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 12),
            OutlinedButton.icon(
              onPressed: onRetry,
              icon: const Icon(Icons.refresh),
              label: const Text('Try again'),
            ),
          ],
        ),
      ),
    );
  }
}
