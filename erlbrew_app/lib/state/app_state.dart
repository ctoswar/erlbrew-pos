import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../models/app_models.dart';
import '../services/firebase_auth_service.dart';
import '../services/local_cache.dart';
import '../services/pos_api_service.dart';

/// Riverpod state for the customer app.
///
/// Every provider here is kept alive for the lifetime of the process (the
/// default in Riverpod 3), which is what makes tab switches instant: the
/// Rewards / Pickup / Profile tabs read the same in-memory snapshot instead of
/// re-fetching on every rebuild. Each snapshot is also mirrored to
/// [LocalCache] so a cold start paints real data on the first frame.
///
/// Loading strategy (applies to all providers below):
/// 1. read the cached snapshot and return it immediately;
/// 2. refresh from the API in the background and swap the data in place;
/// 3. only the very first run (no cache) shows skeletons.
class RewardsData {
  const RewardsData({
    required this.profile,
    required this.points,
    required this.tier,
    required this.rewards,
    required this.history,
    required this.redemptions,
    required this.missions,
  });

  final AppUser? profile;
  final int points;
  final String tier;
  final List<Map<String, dynamic>> rewards;
  final List<Map<String, dynamic>> history;
  final List<Map<String, dynamic>> redemptions;
  final List<Map<String, dynamic>> missions;

  RewardsData copyWith({
    AppUser? profile,
    int? points,
    String? tier,
    List<Map<String, dynamic>>? rewards,
    List<Map<String, dynamic>>? history,
    List<Map<String, dynamic>>? redemptions,
    List<Map<String, dynamic>>? missions,
  }) {
    return RewardsData(
      profile: profile ?? this.profile,
      points: points ?? this.points,
      tier: tier ?? this.tier,
      rewards: rewards ?? this.rewards,
      history: history ?? this.history,
      redemptions: redemptions ?? this.redemptions,
      missions: missions ?? this.missions,
    );
  }

  Map<String, dynamic> toJson() => {
        'profile': profile == null ? null : _userToJson(profile!),
        'points': points,
        'tier': tier,
        'rewards': rewards,
        'history': history,
        'redemptions': redemptions,
        'missions': missions,
      };

  static RewardsData? fromJson(Map<String, dynamic> json) {
    final profile = json['profile'];
    return RewardsData(
      profile: profile is Map<String, dynamic> ? _userFromJson(profile) : null,
      points: (json['points'] as num?)?.toInt() ?? 0,
      tier: json['tier']?.toString() ?? 'bronze',
      rewards: _maps(json['rewards']),
      history: _maps(json['history']),
      redemptions: _maps(json['redemptions']),
      missions: _maps(json['missions']),
    );
  }
}

const String _rewardsCacheKey = 'erlbrew_rewards_cache_v1';
const String _pickupCacheKey = 'erlbrew_pickup_cache_v1';
const String _profileCacheKey = 'erlbrew_profile_cache_v1';

Map<String, dynamic> _userToJson(AppUser user) => {
      'id': user.id,
      'name': user.name,
      'username': user.username,
      'email': user.email,
      'points': user.points,
      'tier': user.tier,
      'total_orders': user.totalOrders,
      'total_spent': user.totalSpent,
      'isAdmin': user.isAdmin,
    };

AppUser? _userFromJson(Map<String, dynamic> json) {
  final id = json['id']?.toString() ?? '';
  if (id.isEmpty) return null;
  return AppUser.fromMap(id, json);
}

List<Map<String, dynamic>> _maps(Object? value) {
  if (value is! List) return const [];
  return value.whereType<Map<String, dynamic>>().toList();
}

final rewardsProvider =
    AsyncNotifierProvider<RewardsNotifier, RewardsData>(RewardsNotifier.new);

class RewardsNotifier extends AsyncNotifier<RewardsData> {
  @override
  Future<RewardsData> build() async {
    final cached = await _readCache();
    if (cached == null) return _fetch();
    // Paint from cache now; the network result replaces it in place. No
    // skeleton, no layout jump.
    unawaited(_refreshSilently());
    return cached;
  }

  /// Pull-to-refresh: actually waits for the network.
  Future<void> refreshNow() async {
    try {
      state = AsyncData(await _fetch());
    } catch (error, stackTrace) {
      // Keep showing the cached data if one exists; otherwise surface it.
      if (state.value == null) {
        state = AsyncError<RewardsData>(error, stackTrace);
      }
    }
  }

  /// Optimistic balance update after a redeem/claim, then reconcile.
  void applyBalance(int points, String tier) {
    final current = state.value;
    if (current == null) return;
    state = AsyncData(current.copyWith(points: points, tier: tier));
  }

  /// Swap in a freshly edited profile so every tab that reads the snapshot
  /// (Rewards header, Profile) updates without a network round-trip.
  void applyProfile(AppUser user) {
    final current = state.value;
    if (current == null) return;
    state = AsyncData(
      current.copyWith(
        profile: user,
        points: user.points,
        tier: user.tier,
      ),
    );
  }

  Future<void> _refreshSilently() async {
    try {
      final fresh = await _fetch();
      state = AsyncData(fresh);
    } catch (_) {
      // Transient failure — the cached snapshot stays on screen.
    }
  }

  Future<RewardsData> _fetch() async {
    final api = PosApiService.instance;

    // One round of parallel requests instead of the old sequential chain.
    final primary = await Future.wait<dynamic>([
      api.getPoints(),
      api.getRewards(),
      api.getProfile(),
    ]);

    final history = await _or(
      api.getPointsHistory(limit: 10),
      const <String, dynamic>{},
    );
    final redemptions = await _or(
      api.getRedemptions(),
      const <Map<String, dynamic>>[],
    );
    final missions = await _or(
      api.getMissions(),
      const <Map<String, dynamic>>[],
    );

    final points = (primary[0] as Map<String, dynamic>);
    final profile = primary[2] as AppUser;

    final data = RewardsData(
      profile: profile,
      points: (points['points'] as num?)?.toInt() ?? 0,
      tier: points['tier']?.toString() ?? 'bronze',
      rewards: List<Map<String, dynamic>>.from(primary[1] as List),
      history: _maps(history['history']),
      redemptions: List<Map<String, dynamic>>.from(redemptions as List),
      missions: List<Map<String, dynamic>>.from(missions as List),
    );

    unawaited(LocalCache.writeMap(_rewardsCacheKey, data.toJson()));
    unawaited(LocalCache.writeMap(_profileCacheKey, _userToJson(profile)));
    return data;
  }

  Future<RewardsData?> _readCache() async {
    final json = await LocalCache.readMap(_rewardsCacheKey);
    return json == null ? null : RewardsData.fromJson(json);
  }
}

Future<T> _or<T>(Future<T> request, T fallback) async {
  try {
    return await request;
  } catch (_) {
    return fallback;
  }
}

/// Pickup tab order history — one shared list, cached across tab switches
/// and cold starts.
final pickupOrdersProvider =
    AsyncNotifierProvider<PickupOrdersNotifier, List<Map<String, dynamic>>>(
  PickupOrdersNotifier.new,
);

class PickupOrdersNotifier
    extends AsyncNotifier<List<Map<String, dynamic>>> {
  @override
  Future<List<Map<String, dynamic>>> build() async {
    final cached = await LocalCache.readList(_pickupCacheKey);
    if (cached == null) return _fetch();
    unawaited(_refreshSilently());
    return cached;
  }

  Future<void> refreshNow() async {
    try {
      state = AsyncData(await _fetch());
    } catch (error, stackTrace) {
      if (state.value == null) {
        state = AsyncError<List<Map<String, dynamic>>>(error, stackTrace);
      }
    }
  }

  Future<void> _refreshSilently() async {
    try {
      state = AsyncData(await _fetch());
    } catch (_) {
      // Keep the cached list.
    }
  }

  Future<List<Map<String, dynamic>>> _fetch() async {
    final orders = await PosApiService.instance.getOrderHistory(limit: 20);
    unawaited(LocalCache.writeList(_pickupCacheKey, orders));
    return orders;
  }
}

/// The customer's Firestore notification inbox. Watched by the in-app banner
/// (in the shell) and the unread badge (in the Rewards app bar) — one shared
/// Firestore listener instead of one per widget, and auto-disposed when the
/// last listener goes away.
final notificationsProvider =
    StreamProvider.family<QuerySnapshot<Map<String, dynamic>>, String>(
  (ref, uid) => FirebaseAuthService.instance.notificationsStreamFor(uid),
  isAutoDispose: true,
);

/// Clears every cached slice. Called on logout so the next account never
/// sees the previous customer's points.
Future<void> clearCustomerCaches() async {
  await Future.wait([
    LocalCache.remove(_rewardsCacheKey),
    LocalCache.remove(_pickupCacheKey),
    LocalCache.remove(_profileCacheKey),
  ]);
}
