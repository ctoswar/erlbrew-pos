import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';

import '../services/firebase_auth_service.dart';
import '../services/pos_api_service.dart';
import '../state/app_state.dart';
import '../theme/app_theme.dart';
import '../utils/mission_icons.dart';
import '../utils/reward_icons.dart';
import '../widgets/animated_counter.dart';
import '../widgets/empty_state.dart';
import '../widgets/fade_slide_in.dart';
import '../widgets/luxury_button.dart';
import '../widgets/motion.dart';
import '../widgets/page_transitions.dart';
import '../widgets/shimmer.dart';
import 'my_qr_screen.dart';
import 'notifications_screen.dart';

/// Rewards dashboard.
///
/// Every slice it renders (points, tier, profile, rewards, history, missions)
/// comes from the shared, kept-alive [rewardsProvider]. That means:
///   * switching tabs never shows a skeleton again — the snapshot is already
///     in memory;
///   * a cold start paints the cached snapshot on the first frame (real name,
///     real balance) and refreshes it in place;
///   * a skeleton only ever appears when there is genuinely nothing to show.
class RewardsScreen extends ConsumerStatefulWidget {
  const RewardsScreen({super.key});

  @override
  ConsumerState<RewardsScreen> createState() => _RewardsScreenState();
}

class _RewardsScreenState extends ConsumerState<RewardsScreen> {
  bool _redeeming = false;
  int? _claimingMissionId;

  Future<void> _refresh() => ref.read(rewardsProvider.notifier).refreshNow();

  String _missionRepeatLabel(String? interval) {
    switch (interval) {
      case 'weekly':
        return 'this week';
      case 'once':
        return 'all-time';
      default:
        return 'today';
    }
  }

  String _tierLabel(String tier) {
    switch (tier) {
      case 'platinum':
        return '⭐ Platinum';
      case 'gold':
        return '🥇 Gold';
      case 'silver':
        return '🥈 Silver';
      default:
        return '🥉 Bronze';
    }
  }

  Color _tierColor(String tier) {
    switch (tier) {
      case 'platinum':
        return const Color(0xFFE5E4E2);
      case 'gold':
        return const Color(0xFFD4AF37);
      case 'silver':
        return const Color(0xFFC0C0C0);
      default:
        return const Color(0xFFCD7F32);
    }
  }

  @override
  Widget build(BuildContext context) {
    final async = ref.watch(rewardsProvider);
    final data = async.value;
    final error = async.error;

    // Nothing cached and still loading → the only case where a skeleton is
    // honest. Every later visit renders cached data immediately.
    if (data == null) {
      return Scaffold(
        appBar: AppBar(
          title: const Text('Rewards'),
          actions: [
            const RewardsNotificationBell(),
            IconButton(
              icon: const Icon(Icons.qr_code_2),
              tooltip: 'Show my QR code',
              onPressed: _showMyQr,
            ),
          ],
        ),
        body: error != null
            ? _ErrorState(message: error.toString(), onRetry: _refresh)
            : const SafeArea(
                child: Padding(
                  padding: EdgeInsets.all(20),
                  child: SkeletonTileList(count: 4),
                ),
              ),
      );
    }

    final name = data.profile?.name ??
        PosApiService.instance.currentCustomer?.name ??
        '';
    final displayName = name.isEmpty ? '' : name.split(' ').first;
    final points = data.points;
    final tier = data.tier;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Rewards'),
        actions: [
          const RewardsNotificationBell(),
          IconButton(
            icon: const Icon(Icons.qr_code_2),
            tooltip: 'Show my QR code',
            onPressed: _showMyQr,
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _refresh,
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            // Header: fades + rises on first show, then stays put. Keyed by
            // the customer so signing into a different account re-plays it.
            FadeSlideIn(
              key: ValueKey('header-${data.profile?.id ?? 'none'}'),
              child: RepaintBoundary(
                child: _PointsHeader(
                  displayName: displayName,
                  points: points,
                  tier: tier,
                  tierLabel: _tierLabel(tier),
                  tierColor: _tierColor(tier),
                ),
              ),
            ),
            const SizedBox(height: 14),
            if (error != null) ...[
              FadeSlideIn(
                delay: const Duration(milliseconds: 70),
                child:
                    _InlineError(message: error.toString(), onRetry: _refresh),
              ),
              const SizedBox(height: 14),
            ],
            FadeSlideIn(
              delay: const Duration(milliseconds: 90),
              child: SizedBox(
                width: double.infinity,
                child: LuxuryButton(
                  label: 'Show My QR Code',
                  icon: Icons.qr_code_2,
                  onPressed: _showMyQr,
                ),
              ),
            ),
            const SizedBox(height: 24),
            const _SectionHeading(
              title: 'Missions',
              delay: Duration(milliseconds: 130),
            ),
            const SizedBox(height: 12),
            if (async.isLoading && data.missions.isEmpty)
              const SkeletonTileList(count: 2)
            else if (data.missions.isEmpty)
              const Padding(
                padding: EdgeInsets.only(bottom: 8),
                child: EmptyState(
                  icon: Icons.flag_outlined,
                  title: 'No missions right now',
                  subtitle: 'Check back soon for new challenges!',
                  compact: true,
                ),
              )
            else
              for (final entry in data.missions.asMap().entries)
                FadeSlideIn(
                  delay: fadeStagger(
                    entry.key,
                    step: const Duration(milliseconds: 60),
                  ),
                  child: RepaintBoundary(
                    child: Padding(
                      padding: const EdgeInsets.only(bottom: 12),
                      child: _missionCard(entry.value),
                    ),
                  ),
                ),
            const SizedBox(height: 24),
            const _SectionHeading(
              title: 'Points History',
              delay: Duration(milliseconds: 160),
            ),
            const SizedBox(height: 12),
            if (data.history.isEmpty)
              const Padding(
                padding: EdgeInsets.only(bottom: 8),
                child: EmptyState(
                  icon: Icons.stairs_outlined,
                  title: 'No points history yet',
                  subtitle: 'Place an order to start earning!',
                  compact: true,
                ),
              )
            else
              for (final entry in data.history.asMap().entries)
                FadeSlideIn(
                  delay: fadeStagger(
                    entry.key,
                    step: const Duration(milliseconds: 50),
                  ),
                  child: Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: _historyRow(entry.value),
                  ),
                ),
            const SizedBox(height: 24),
            const _SectionHeading(
              title: 'Redeem Points',
              delay: Duration(milliseconds: 250),
            ),
            const SizedBox(height: 12),
            if (data.rewards.isEmpty)
              Card(
                child: Padding(
                  padding: EdgeInsets.all(16),
                  child: Center(
                    child: Text(
                      'No rewards available yet',
                      style: TextStyle(
                        color: Theme.of(context).colorScheme.onSurfaceVariant,
                      ),
                    ),
                  ),
                ),
              )
            else
              for (final entry in data.rewards.asMap().entries)
                FadeSlideIn(
                  delay: fadeStagger(
                    entry.key,
                    step: const Duration(milliseconds: 70),
                  ),
                  child: RepaintBoundary(
                    child: Padding(
                      padding: const EdgeInsets.only(bottom: 12),
                      child: _rewardCard(entry.value, points),
                    ),
                  ),
                ),
            if (data.redemptions.isNotEmpty) ...[
              const SizedBox(height: 24),
              const _SectionHeading(
                title: 'Redemption History',
                delay: Duration(milliseconds: 350),
              ),
              const SizedBox(height: 12),
              for (final entry in data.redemptions.asMap().entries)
                FadeSlideIn(
                  delay: fadeStagger(
                    entry.key,
                    step: const Duration(milliseconds: 50),
                  ),
                  child: Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: _redemptionRow(entry.value),
                  ),
                ),
            ],
            const SizedBox(height: 40),
          ],
        ),
      ),
    );
  }

  // ── Rows & cards ────────────────────────────────────────────────────

  Widget _missionCard(Map<String, dynamic> mission) {
    final palette = context.palette;
    final target = (mission['target'] as num?)?.toInt() ?? 0;
    final progress = (mission['progress'] as num?)?.toInt() ?? 0;
    final reward = (mission['points_reward'] as num?)?.toInt() ?? 0;
    final claimed = mission['claimed'] == true;
    final complete = target > 0 && progress >= target;
    final title = mission['title']?.toString() ?? '';
    final description = mission['description']?.toString() ?? '';
    final isClaiming = _claimingMissionId == (mission['id'] as num?)?.toInt();

    return Card(
      child: Opacity(
        opacity: claimed ? 0.65 : 1,
        // Tweening the progress value animates the bar to its new width
        // instead of jumping when fresh progress lands.
        child: TweenAnimationBuilder<double>(
          tween: Tween(
            begin: 0,
            end: target <= 0 ? 0 : (progress / target).clamp(0.0, 1.0),
          ),
          duration: motionDuration(context, const Duration(milliseconds: 600)),
          curve: Curves.easeOutCubic,
          builder: (context, value, child) => Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              children: [
                Row(
                  children: [
                    MissionIcon(
                      iconKey: mission['iconKey']?.toString(),
                      title: title,
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            title,
                            style: TextStyle(
                              color: palette.ink,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          if (description.isNotEmpty) ...[
                            const SizedBox(height: 2),
                            Text(
                              description,
                              style: TextStyle(
                                color: palette.mutedInk,
                                fontSize: 12.5,
                              ),
                            ),
                          ],
                          const SizedBox(height: 6),
                          Row(
                            children: [
                              Expanded(
                                child: ClipRRect(
                                  borderRadius: BorderRadius.circular(4),
                                  child: LinearProgressIndicator(
                                    value: value,
                                    minHeight: 6,
                                    backgroundColor: palette.mutedInk
                                        .withValues(alpha: 0.15),
                                    color: complete
                                        ? palette.accentStrong
                                        : palette.positive,
                                  ),
                                ),
                              ),
                              const SizedBox(width: 10),
                              Text(
                                '$progress / $target ${_missionRepeatLabel(mission['repeat_interval']?.toString())}',
                                style: TextStyle(
                                  fontSize: 11,
                                  color: palette.mutedInk,
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                if (claimed)
                  Row(
                    mainAxisAlignment: MainAxisAlignment.end,
                    children: [
                      Icon(
                        Icons.check_circle_outline,
                        size: 15,
                        color: palette.positive,
                      ),
                      SizedBox(width: 5),
                      Text(
                        'Claimed',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: palette.positive,
                        ),
                      ),
                    ],
                  )
                else
                  SizedBox(
                    width: double.infinity,
                    height: 36,
                    child: PressableScale(
                      child: FilledButton(
                        style: FilledButton.styleFrom(
                          backgroundColor: complete
                              ? palette.accentStrong
                              : palette.mutedInk,
                          foregroundColor: palette.onAccent,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(10),
                          ),
                        ),
                        onPressed: complete && !isClaiming
                            ? () => _claimMission(mission)
                            : null,
                        child: isClaiming
                            ? SizedBox(
                                width: 16,
                                height: 16,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: palette.onAccent,
                                ),
                              )
                            : Text(
                                complete
                                    ? 'Claim +$reward points'
                                    : '+$reward points on completion',
                                style: const TextStyle(
                                  fontWeight: FontWeight.w700,
                                  fontSize: 12.5,
                                ),
                              ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _historyRow(Map<String, dynamic> item) {
    final palette = context.palette;
    final points = item['points'] is num
        ? (item['points'] as num).toInt()
        : int.tryParse(item['points']?.toString() ?? '') ?? 0;
    final notes = item['notes'] ?? '';
    final earned = points >= 0;
    return Card(
      child: ListTile(
        leading: Container(
          width: 40,
          height: 40,
          decoration: BoxDecoration(
            color: earned
                ? palette.positive.withValues(alpha: 0.15)
                : palette.negative.withValues(alpha: 0.1),
            borderRadius: BorderRadius.circular(10),
          ),
          child: Icon(
            earned ? Icons.add_circle_outline : Icons.remove_circle_outline,
            color: earned ? palette.positive : palette.negative,
            size: 20,
          ),
        ),
        title: Text(
          notes.isNotEmpty
              ? notes
              : (earned ? 'Points earned' : 'Points redeemed'),
          style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
        ),
        subtitle: Text(
          _formatTimestamp(item['created_at']),
          style: TextStyle(fontSize: 11, color: palette.mutedInk),
        ),
        trailing: Text(
          '${points > 0 ? '+' : ''}$points pts',
          style: TextStyle(
            fontWeight: FontWeight.w700,
            fontSize: 13,
            color: earned ? palette.positive : palette.negative,
          ),
        ),
      ),
    );
  }

  Widget _rewardCard(Map<String, dynamic> item, int balance) {
    final palette = context.palette;
    final pointsCost = (item['points_cost'] as num?)?.toInt() ?? 0;
    final affordable = balance >= pointsCost;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Row(
          children: [
            Container(
              width: 46,
              height: 46,
              decoration: BoxDecoration(
                color: palette.accentSoft,
                borderRadius: BorderRadius.circular(14),
              ),
              alignment: Alignment.center,
              child: rewardIconVisual(
                iconKey: item['icon_key']?.toString(),
                title: item['title']?.toString(),
                description: item['description']?.toString(),
                emoji: item['emoji']?.toString(),
              ),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    item['title'] ?? '',
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    item['description'] ?? '',
                    style: TextStyle(
                      color: palette.mutedInk,
                      fontSize: 12.5,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 10),
            AnimatedOpacity(
              opacity: affordable && !_redeeming ? 1 : 0.45,
              duration:
                  motionDuration(context, const Duration(milliseconds: 200)),
              child: PressableScale(
                child: FilledButton(
                  style: FilledButton.styleFrom(
                    backgroundColor:
                        affordable ? palette.ink : palette.mutedInk,
                    foregroundColor:
                        affordable ? palette.accent : palette.raisedSurface,
                    minimumSize: const Size(0, 36),
                    padding: const EdgeInsets.symmetric(horizontal: 14),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(10),
                    ),
                  ),
                  onPressed:
                      affordable && !_redeeming ? () => _redeem(item) : null,
                  child: _redeeming
                      ? SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: palette.raisedSurface,
                          ),
                        )
                      : Text(
                          '$pointsCost pts',
                          style: GoogleFonts.quicksand(
                            fontWeight: FontWeight.w700,
                            fontSize: 12.5,
                          ),
                        ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _redemptionRow(Map<String, dynamic> item) {
    final palette = context.palette;
    return Card(
      child: ListTile(
        leading: Container(
          width: 40,
          height: 40,
          decoration: BoxDecoration(
            color: palette.accent.withValues(alpha: 0.12),
            borderRadius: BorderRadius.circular(10),
          ),
          alignment: Alignment.center,
          child: rewardIconVisual(
            iconKey: item['icon_key']?.toString(),
            title: item['title']?.toString(),
            emoji: item['emoji']?.toString(),
            iconSize: 28,
            emojiFontSize: 18,
          ),
        ),
        title: Text(
          item['title'] ?? '',
          style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
        ),
        subtitle: Text(
          _formatTimestamp(item['created_at']),
          style: TextStyle(fontSize: 11, color: palette.mutedInk),
        ),
        trailing: Text(
          '-${item['points_spent'] ?? 0} pts',
          style: TextStyle(
            fontWeight: FontWeight.w700,
            fontSize: 13,
            color: palette.negative,
          ),
        ),
      ),
    );
  }

  static String _formatTimestamp(Object? value) {
    if (value == null) return '';
    try {
      final dt = DateTime.parse(value.toString());
      return '${dt.month}/${dt.day} '
          '${dt.hour}:${dt.minute.toString().padLeft(2, '0')}';
    } catch (_) {
      final raw = value.toString();
      return raw.length > 16 ? raw.substring(0, 16) : raw;
    }
  }

  // ── Actions ─────────────────────────────────────────────────────────

  Future<void> _showMyQr() async {
    await Navigator.of(context).push(fadeThrough(const MyQrScreen()));
    // Balance may have changed while the QR was open (staff scanned it).
    if (mounted) unawaited(_refresh());
  }

  Future<void> _claimMission(Map<String, dynamic> mission) async {
    if (_claimingMissionId != null) return;
    final missionId = (mission['id'] as num?)?.toInt() ?? 0;
    final title = mission['title']?.toString() ?? 'Mission';
    final reward = (mission['points_reward'] as num?)?.toInt() ?? 0;

    setState(() => _claimingMissionId = missionId);
    try {
      final result = await PosApiService.instance.claimMission(missionId);
      final balance = (result['balance'] as num?)?.toInt();
      final tier = result['tier']?.toString();
      if (balance != null) {
        ref.read(rewardsProvider.notifier).applyBalance(
              balance,
              tier ?? ref.read(rewardsProvider).value?.tier ?? 'bronze',
            );
      }
      unawaited(_refresh());
      if (!mounted) return;
      await showDialog<void>(
        context: context,
        builder: (_) => TweenAnimationBuilder<double>(
          tween: Tween(begin: 0, end: 1),
          duration: motionDuration(context, const Duration(milliseconds: 320)),
          curve: Curves.easeOutBack,
          builder: (context, t, child) =>
              Transform.scale(scale: t, child: child),
          child: AlertDialog(
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(16),
            ),
            title: const Text('Mission Complete! 🎉'),
            content: Text(
              'You earned $reward points from "$title". Keep the streak going!',
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.of(context).pop(),
                child: const Text('Done'),
              ),
            ],
          ),
        ),
      );
    } on PosApiServiceException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Claim failed: ${e.message}')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Claim failed: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _claimingMissionId = null);
    }
  }

  Future<void> _redeem(Map<String, dynamic> reward) async {
    if (_redeeming) return;
    final rewardId = reward['id'];
    final rewardTitle = reward['title'] ?? '';
    final pointsCost = (reward['points_cost'] as num?)?.toInt() ?? 0;
    final balance = ref.read(rewardsProvider).value?.points ?? 0;

    if (balance < pointsCost) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Not enough points for $rewardTitle')),
      );
      return;
    }

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: Text('Redeem $rewardTitle?'),
        content: Text('This will deduct $pointsCost points from your balance.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: Text(
              'Redeem',
              style: TextStyle(
                color: Theme.of(context).colorScheme.secondary,
              ),
            ),
          ),
        ],
      ),
    );

    if (confirmed != true || !mounted) return;

    setState(() => _redeeming = true);
    try {
      final result = await PosApiService.instance.redeemReward(rewardId);
      final newBalance = (result['balance'] as num?)?.toInt();
      final tier = result['tier']?.toString();
      if (newBalance != null) {
        ref.read(rewardsProvider.notifier).applyBalance(
              newBalance,
              tier ?? ref.read(rewardsProvider).value?.tier ?? 'bronze',
            );
      }
      unawaited(_refresh());

      if (!mounted) return;
      await showDialog<void>(
        context: context,
        builder: (_) => TweenAnimationBuilder<double>(
          tween: Tween(begin: 0, end: 1),
          duration: motionDuration(context, const Duration(milliseconds: 320)),
          curve: Curves.easeOutBack,
          builder: (context, t, child) =>
              Transform.scale(scale: t, child: child),
          child: AlertDialog(
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(16),
            ),
            title: const Text('Reward Redeemed!'),
            content: Text(
              'Show this screen to the barista to claim: $rewardTitle.',
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.of(context).pop(),
                child: const Text('Done'),
              ),
            ],
          ),
        ),
      );
    } on PosApiServiceException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Redemption failed: ${e.message}')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Redemption failed: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _redeeming = false);
    }
  }
}

/// The onyx membership card. Isolated in its own widget so a points change
/// only rebuilds this subtree (and it is wrapped in a RepaintBoundary), not
/// the three long lists below it.
class _PointsHeader extends StatelessWidget {
  const _PointsHeader({
    required this.displayName,
    required this.points,
    required this.tier,
    required this.tierLabel,
    required this.tierColor,
  });

  final String displayName;
  final int points;
  final String tier;
  final String tierLabel;
  final Color tierColor;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: AppColors.onyxGradient,
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: palette.accent.withValues(alpha: 0.35)),
        boxShadow: [
          BoxShadow(
            color: palette.ink.withValues(alpha: 0.32),
            blurRadius: 24,
            offset: const Offset(0, 12),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Flexible(
                child: Text(
                  displayName.isEmpty
                      ? 'Welcome back 👋'
                      : 'Hi, $displayName 👋',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: palette.onDarkSurface.withValues(alpha: 0.8),
                    fontSize: 14,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                decoration: BoxDecoration(
                  color: tierColor.withValues(alpha: 0.2),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: tierColor.withValues(alpha: 0.5)),
                ),
                child: Text(
                  tierLabel,
                  style: TextStyle(
                    color: tierColor,
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            crossAxisAlignment: CrossAxisAlignment.baseline,
            textBaseline: TextBaseline.alphabetic,
            children: [
              AnimatedCounter(
                value: points,
                style: TextStyle(
                  color: palette.onDarkSurface,
                  fontSize: 42,
                  fontWeight: FontWeight.bold,
                  height: 1,
                ),
              ),
              const SizedBox(width: 8),
              Text(
                'points',
                style: TextStyle(
                  color: palette.accent.withValues(alpha: 0.85),
                  fontSize: 16,
                ),
              ),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            'Keep ordering to unlock more rewards',
            style: TextStyle(
              color: palette.onDarkSurface.withValues(alpha: 0.55),
              fontSize: 12,
            ),
          ),
          const SizedBox(height: 14),
          Container(
            height: 1,
            color: palette.onDarkSurface.withValues(alpha: 0.12),
          ),
          const SizedBox(height: 10),
          Text(
            'ERLBREW MEMBER',
            style: TextStyle(
              color: palette.accent.withValues(alpha: 0.6),
              fontSize: 10.5,
              fontWeight: FontWeight.w600,
              letterSpacing: 2.4,
            ),
          ),
        ],
      ),
    );
  }
}

/// Section title with the shared 160 ms fade-and-rise used across the app.
class _SectionHeading extends StatelessWidget {
  const _SectionHeading({required this.title, required this.delay});

  final String title;
  final Duration delay;

  @override
  Widget build(BuildContext context) {
    return FadeSlideIn(
      delay: delay,
      child: Text(title, style: Theme.of(context).textTheme.titleLarge),
    );
  }
}

class _InlineError extends StatelessWidget {
  const _InlineError({required this.message, required this.onRetry});

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: palette.negative.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: palette.negative.withValues(alpha: 0.25)),
      ),
      child: Row(
        children: [
          Icon(Icons.error_outline, color: palette.negative, size: 20),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              message,
              style: TextStyle(color: palette.negative, fontSize: 13),
            ),
          ),
          TextButton(onPressed: onRetry, child: const Text('Retry')),
        ],
      ),
    );
  }
}

class _ErrorState extends StatelessWidget {
  const _ErrorState({required this.message, required this.onRetry});

  final String message;
  final VoidCallback onRetry;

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
            Text(message, textAlign: TextAlign.center),
            const SizedBox(height: 16),
            ElevatedButton.icon(
              onPressed: onRetry,
              icon: const Icon(Icons.refresh),
              label: const Text('Retry'),
            ),
          ],
        ),
      ),
    );
  }
}

/// Bell icon in the Rewards app bar with an unread dot badge. Reads the same
/// shared [notificationsProvider] stream as the shell banner, so one Firestore
/// listener feeds both and the badge always agrees with the inbox.
class RewardsNotificationBell extends ConsumerWidget {
  const RewardsNotificationBell({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final palette = context.palette;
    final uid = FirebaseAuthService.instance.currentUserId ?? '';
    final docs = ref.watch(notificationsProvider(uid)).value?.docs ??
        const <QueryDocumentSnapshot<Map<String, dynamic>>>[];
    final unread = docs.where((d) => d.data()['read'] != true).length;

    return IconButton(
      icon: Stack(
        clipBehavior: Clip.none,
        children: [
          const Icon(Icons.notifications_outlined),
          if (unread > 0)
            Positioned(
              top: -2,
              right: -2,
              child: Container(
                padding: const EdgeInsets.all(3),
                decoration: BoxDecoration(
                  color: palette.accent,
                  shape: BoxShape.circle,
                ),
                constraints: const BoxConstraints(minWidth: 14, minHeight: 14),
                child: Text(
                  unread > 9 ? '9+' : '$unread',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    color: palette.onAccent,
                    fontSize: 8,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ),
        ],
      ),
      tooltip: 'Notifications',
      onPressed: () {
        Navigator.of(context).push(fadeThrough(const NotificationsScreen()));
      },
    );
  }
}
