import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:http/http.dart' as http;
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../models/app_models.dart';
import 'local_cache.dart';

/// HTTP client for the POS backend API.
/// Handles authentication, token storage, and all API calls.
class PosApiService {
  PosApiService._();
  static final PosApiService instance = PosApiService._();
  static const FlutterSecureStorage _secureStorage = FlutterSecureStorage();

  /// Base URL of the POS backend.
  /// Set per-build via an env file (--dart-define-from-file=config/.env —
  /// see config/env.example, or use .\build_apk.ps1) or directly:
  ///   --dart-define=POS_API_URL=http://your-ip:3001
  /// For Android emulator use 10.0.2.2, for iOS simulator use localhost,
  /// for physical devices use the machine's LAN IP.
  static const String baseUrl = String.fromEnvironment(
    'POS_API_URL',
    defaultValue: 'http://localhost:3001',
  );

  static const Duration _timeout = Duration(seconds: 15);

  String? _token;
  String? _staffToken;
  AppUser? _currentCustomer;

  /// Current authenticated customer (null if not logged in)
  AppUser? get currentCustomer => _currentCustomer;
  bool get isLoggedIn => _token != null && _currentCustomer != null;
  bool get isStaffLoggedIn => _staffToken != null;

  /// Puts a cached profile into memory before the POS session is restored, so
  /// the UI can greet the customer by name on the first frame instead of
  /// showing a placeholder. Replaced by the server copy a moment later.
  void seedCustomer(AppUser user) => _currentCustomer = user;

  /// HTTP headers with customer auth token
  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        if (_token != null) 'Authorization': 'Bearer $_token',
      };

  /// HTTP headers with staff/admin auth token
  Map<String, String> get _adminHeaders => {
        'Content-Type': 'application/json',
        if (_staffToken != null) 'Authorization': 'Bearer $_staffToken',
      };

  /// Initialize: load saved tokens and profile from SharedPreferences
  Future<void> init() async {
    if (kIsWeb) return;
    final prefs = await SharedPreferences.getInstance();
    _token = await _secureStorage.read(key: 'pos_token');
    _staffToken = await _secureStorage.read(key: 'pos_staff_token');
    final customerJson = prefs.getString('pos_customer');
    if (_token != null && customerJson != null) {
      try {
        final data = jsonDecode(customerJson);
        _currentCustomer = AppUser.fromMap(
          data['id'].toString(),
          data,
        );
      } catch (_) {
        // Invalid saved data, clear it
        await logout();
      }
    }
  }

  /// Save token and customer to SharedPreferences
  Future<void> _saveSession(String token, AppUser customer) async {
    _token = token;
    _currentCustomer = customer;
    // Cache the profile on every platform (web included) so the next cold
    // start paints the real name/points immediately.
    await LocalCache.writeMap(
        'erlbrew_profile_cache_v1', _customerToJson(customer));
    if (kIsWeb) return;
    final prefs = await SharedPreferences.getInstance();
    await _secureStorage.write(key: 'pos_token', value: token);
    await prefs.setString(
        'pos_customer', jsonEncode(_customerToJson(customer)));
  }

  Map<String, dynamic> _customerToJson(AppUser customer) => {
        'id': customer.id,
        'name': customer.name,
        'username': customer.username,
        'email': customer.email,
        'points': customer.points,
        'tier': customer.tier,
        'totalOrders': customer.totalOrders,
        'totalSpent': customer.totalSpent,
        'isAdmin': customer.isAdmin,
      };

  /// Keep the in-memory customer and the on-disk profile cache in step.
  Future<void> _rememberCustomer(AppUser customer) async {
    _currentCustomer = customer;
    await LocalCache.writeMap(
      'erlbrew_profile_cache_v1',
      _customerToJson(customer),
    );
  }

  /// Clear saved customer session
  Future<void> logout() async {
    _token = null;
    _currentCustomer = null;
    if (kIsWeb) return;
    final prefs = await SharedPreferences.getInstance();
    await _secureStorage.delete(key: 'pos_token');
    await prefs.remove('pos_customer');
  }

  /// Clear saved staff session
  Future<void> adminLogout() async {
    _staffToken = null;
    if (kIsWeb) return;
    await _secureStorage.delete(key: 'pos_staff_token');
  }

  /// Handle API errors
  dynamic _handleResponse(http.Response response) {
    if (response.statusCode >= 200 && response.statusCode < 300) {
      if (response.body.trim().isEmpty) return null;
      return jsonDecode(response.body);
    }
    try {
      final body = jsonDecode(response.body);
      final message = body is Map && body['error'] != null
          ? body['error'].toString()
          : 'Request failed (${response.statusCode})';
      throw PosApiServiceException(message);
    } on PosApiServiceException {
      rethrow;
    } catch (_) {
      throw PosApiServiceException('Request failed (${response.statusCode})');
    }
  }

  /// Wrap an HTTP future with a timeout
  Future<http.Response> _withTimeout(Future<http.Response> request) async {
    try {
      return await request.timeout(_timeout);
    } on TimeoutException catch (_) {
      throw PosApiServiceException('Connection timed out. Please try again.');
    }
  }

  // ── Auth Endpoints ────────────────────────────────────────────────

  /// Register a new customer account
  Future<AppUser> register({
    required String phone,
    required String name,
    required String firstName,
    required String lastName,
    required String username,
    required String email,
    required String password,
  }) async {
    final response = await _withTimeout(http.post(
      Uri.parse('$baseUrl/api/customers/register'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'phone': phone,
        'name': name,
        'first_name': firstName.trim(),
        'last_name': lastName.trim(),
        'username': username.trim().toLowerCase(),
        'email': email,
        'password': password,
      }),
    ));
    final data = _handleResponse(response);
    final customer =
        AppUser.fromMap(data['customer']['id'].toString(), data['customer']);
    await _saveSession(data['token'], customer);
    return customer;
  }

  /// Login with customer email + password
  Future<AppUser> login({
    required String email,
    required String password,
  }) async {
    final response = await _withTimeout(http.post(
      Uri.parse('$baseUrl/api/customers/login'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'email': email.trim(), 'password': password}),
    ));
    final data = _handleResponse(response);
    final customer =
        AppUser.fromMap(data['customer']['id'].toString(), data['customer']);
    await _saveSession(data['token'], customer);
    return customer;
  }

  Future<AppUser> firebaseCustomerLogin(String idToken,
      {bool autoProvision = false}) async {
    final response = await _withTimeout(http.post(
      Uri.parse('$baseUrl/api/customers/firebase-login'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'idToken': idToken,
        // Google sign-in of a brand-new user: let the server create the
        // customer row instead of answering 404 (old servers without this
        // flag simply ignore it and still answer 404).
        if (autoProvision) 'autoProvision': true,
      }),
    ));
    final data = _handleResponse(response);
    final customer =
        AppUser.fromMap(data['customer']['id'].toString(), data['customer']);
    await _saveSession(data['token'], customer);
    return customer;
  }

  /// Bind the signed-in Firebase user to the customer row on the server so
  /// order notifications can be delivered to the app's Firestore inbox
  /// (users/{uid}/notifications). Idempotent; the server re-verifies the
  /// Firebase ID token. Thrown errors are caught by the caller — this is a
  /// best-effort side quest for every login, never a blocker.
  Future<void> linkFirebaseAccount(String idToken) async {
    final response = await _withTimeout(http.post(
      Uri.parse('$baseUrl/api/customers/link-firebase'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'idToken': idToken}),
    ));
    _handleResponse(response);
  }

  /// Staff/admin login with username + password
  Future<Map<String, dynamic>> staffLogin({
    required String username,
    required String password,
  }) async {
    final response = await _withTimeout(http.post(
      Uri.parse('$baseUrl/api/staff/login'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'username': username, 'password': password}),
    ));
    final data = _handleResponse(response);
    _staffToken = data['token'] as String?;
    if (_staffToken != null) {
      if (kIsWeb) return data;
      await _secureStorage.write(key: 'pos_staff_token', value: _staffToken!);
    }
    return data;
  }

  Future<Map<String, dynamic>> firebaseStaffLogin(String idToken) async {
    final response = await _withTimeout(http.post(
      Uri.parse('$baseUrl/api/staff/firebase-login'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'idToken': idToken}),
    ));
    final data = _handleResponse(response);
    final token = data is Map ? data['token'] : null;
    if (token is! String || token.isEmpty) {
      throw PosApiServiceException('The staff login response was invalid.');
    }
    _staffToken = token;
    if (kIsWeb) return Map<String, dynamic>.from(data as Map);
    await _secureStorage.write(key: 'pos_staff_token', value: token);
    return Map<String, dynamic>.from(data as Map);
  }

  // ── Profile Endpoints ─────────────────────────────────────────────

  /// Get current customer profile from POS
  Future<AppUser> getProfile() async {
    final response = await _withTimeout(http.get(
      Uri.parse('$baseUrl/api/customers/me'),
      headers: _headers,
    ));
    final data = _handleResponse(response);
    final customer = AppUser.fromMap(data['id'].toString(), data);
    await _rememberCustomer(customer);
    // Update saved customer data
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
        'pos_customer', jsonEncode(_customerToJson(customer)));
    return customer;
  }

  /// Update current customer profile
  Future<AppUser> updateProfile({String? name, String? email}) async {
    final response = await _withTimeout(http.put(
      Uri.parse('$baseUrl/api/customers/me'),
      headers: _headers,
      body: jsonEncode({
        if (name != null) 'name': name,
        if (email != null) 'email': email,
      }),
    ));
    final data = _handleResponse(response);
    final customer = AppUser.fromMap(data['id'].toString(), data);
    await _rememberCustomer(customer);
    return customer;
  }

  /// Change the signed-in customer's username (server validates the
  /// format, reserved words and case-insensitive uniqueness).
  Future<AppUser> updateUsername(String username) async {
    final response = await _withTimeout(http.put(
      Uri.parse('$baseUrl/api/customers/me'),
      headers: _headers,
      body: jsonEncode({'username': username.trim().toLowerCase()}),
    ));
    final data = _handleResponse(response);
    final customer = AppUser.fromMap(data['id'].toString(), data);
    await _rememberCustomer(customer);
    // Keep the cached session profile in sync so the username survives
    // an app restart without a network round-trip.
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
        'pos_customer', jsonEncode(_customerToJson(customer)));
    return customer;
  }

  // ── Menu Endpoints ────────────────────────────────────────────────

  /// Menu rarely changes — cache it with a short TTL so re-opening the
  /// order sheet is instant. Within TTL (or when a cache exists that's
  /// worth showing) this serves the cached copy immediately; a stale one
  /// is refreshed in the background (stale-while-revalidate).
  List<MenuItem>? _menuCache;
  DateTime? _menuCachedAt;
  static const Duration _menuCacheTtl = Duration(minutes: 5);

  /// Fetch menu from POS API (source of truth), going through the cache.
  Future<List<MenuItem>> getMenu({bool forceRefresh = false}) async {
    final age = _menuCachedAt == null
        ? null
        : DateTime.now().difference(_menuCachedAt!);
    if (!forceRefresh && _menuCache != null) {
      if (age != null && age < _menuCacheTtl) return _menuCache!;
      // Stale but usable — hand it back now, refresh silently.
      unawaited(
          _refreshMenu().catchError((_) => _menuCache ?? const <MenuItem>[]));
      return _menuCache!;
    }
    return _refreshMenu();
  }

  Future<List<MenuItem>> _refreshMenu() async {
    final response = await _withTimeout(http.get(
      Uri.parse('$baseUrl/api/menu'),
      headers: {'Content-Type': 'application/json'},
    ));
    final data = _handleResponse(response);
    final items = (data as List).map((item) => MenuItem.fromMap(item)).toList();
    _menuCache = items;
    _menuCachedAt = DateTime.now();
    return items;
  }

  /// Drop the cache (admin menu mutations call this) so the next read
  /// fetches fresh.
  void invalidateMenuCache() {
    _menuCache = null;
    _menuCachedAt = null;
  }

  /// Fetch menu grouped by categories (optimized for Flutter)
  Future<Map<String, List<MenuItem>>> getMenuByCategory() async {
    final response = await _withTimeout(http.get(
      Uri.parse('$baseUrl/api/menu/sync'),
      headers: {'Content-Type': 'application/json'},
    ));
    final data = _handleResponse(response);
    final categories = <String, List<MenuItem>>{};
    final catData = data['categories'] as Map<String, dynamic>;
    for (final entry in catData.entries) {
      categories[entry.key] =
          (entry.value as List).map((item) => MenuItem.fromMap(item)).toList();
    }
    return categories;
  }

  // ── Admin Menu Endpoints ──────────────────────────────────────────

  /// Create a new menu item (admin only)
  Future<void> createMenuItem({
    required String id,
    required String name,
    required String category,
    required double price,
    String? emoji,
    String? badge,
    String? description,
  }) async {
    final response = await _withTimeout(http.post(
      Uri.parse('$baseUrl/api/menu'),
      headers: _adminHeaders,
      body: jsonEncode({
        'id': id,
        'name': name,
        'category': category,
        'price': price,
        if (emoji != null) 'emoji': emoji,
        if (badge != null) 'badge': badge,
        if (description != null) 'description': description,
      }),
    ));
    _handleResponse(response);
    invalidateMenuCache();
  }

  /// Update an existing menu item (admin only)
  Future<void> updateMenuItem({
    required String id,
    required String name,
    required String category,
    required double price,
    String? emoji,
    String? badge,
    String? description,
  }) async {
    final response = await _withTimeout(http.put(
      Uri.parse('$baseUrl/api/menu/$id'),
      headers: _adminHeaders,
      body: jsonEncode({
        'name': name,
        'category': category,
        'price': price,
        if (emoji != null) 'emoji': emoji,
        if (badge != null) 'badge': badge,
        if (description != null) 'description': description,
      }),
    ));
    _handleResponse(response);
    invalidateMenuCache();
  }

  /// Delete a menu item (admin only)
  Future<void> deleteMenuItem(String id) async {
    final response = await _withTimeout(http.delete(
      Uri.parse('$baseUrl/api/menu/$id'),
      headers: _adminHeaders,
    ));
    _handleResponse(response);
    invalidateMenuCache();
  }

  // ── Loyalty Endpoints ─────────────────────────────────────────────

  /// Get points balance and recent history
  Future<Map<String, dynamic>> getPoints() async {
    final response = await _withTimeout(http.get(
      Uri.parse('$baseUrl/api/customers/me/points'),
      headers: _headers,
    ));
    return _handleResponse(response);
  }

  /// Get paginated points history
  Future<Map<String, dynamic>> getPointsHistory(
      {int limit = 20, int offset = 0}) async {
    final response = await _withTimeout(http.get(
      Uri.parse(
          '$baseUrl/api/customers/me/points/history?limit=$limit&offset=$offset'),
      headers: _headers,
    ));
    return _handleResponse(response);
  }

  /// Get order history
  Future<List<Map<String, dynamic>>> getOrderHistory(
      {int limit = 20, int offset = 0}) async {
    final response = await _withTimeout(http.get(
      Uri.parse('$baseUrl/api/customers/me/orders?limit=$limit&offset=$offset'),
      headers: _headers,
    ));
    final data = _handleResponse(response);
    return List<Map<String, dynamic>>.from(data as List);
  }

  // ── Rewards Catalog Endpoints ────────────────────────────────────

  /// Fetch active rewards catalog (public)
  Future<List<Map<String, dynamic>>> getRewards() async {
    final response = await _withTimeout(http.get(
      Uri.parse('$baseUrl/api/loyalty/rewards'),
      headers: {'Content-Type': 'application/json'},
    ));
    final data = _handleResponse(response);
    return List<Map<String, dynamic>>.from(data as List);
  }

  /// Fetch ALL rewards including inactive (admin)
  Future<List<Map<String, dynamic>>> getAllRewards() async {
    final response = await _withTimeout(http.get(
      Uri.parse('$baseUrl/api/loyalty/rewards/all'),
      headers: _adminHeaders,
    ));
    final data = _handleResponse(response);
    return List<Map<String, dynamic>>.from(data as List);
  }

  /// Create a reward (admin only)
  ///
  /// [iconKey] is one of the editor dropdown keys ('' = auto-infer from the
  /// name); see `rewardIconChoices` in `lib/utils/reward_icons.dart`.
  Future<Map<String, dynamic>> createReward({
    required String title,
    required String description,
    required int pointsCost,
    String emoji = '🎁',
    String? iconKey,
  }) async {
    final response = await _withTimeout(http.post(
      Uri.parse('$baseUrl/api/loyalty/rewards'),
      headers: _adminHeaders,
      body: jsonEncode({
        'title': title,
        'description': description,
        'points_cost': pointsCost,
        'emoji': emoji,
        if (iconKey != null) 'icon_key': iconKey,
      }),
    ));
    return _handleResponse(response);
  }

  /// Update a reward (admin only)
  ///
  /// Pass [iconKey] as '' to reset a reward's icon back to auto.
  Future<void> updateReward({
    required int id,
    String? title,
    String? description,
    int? pointsCost,
    String? emoji,
    String? iconKey,
    bool? isActive,
  }) async {
    final response = await _withTimeout(http.put(
      Uri.parse('$baseUrl/api/loyalty/rewards/$id'),
      headers: _adminHeaders,
      body: jsonEncode({
        if (title != null) 'title': title,
        if (description != null) 'description': description,
        if (pointsCost != null) 'points_cost': pointsCost,
        if (emoji != null) 'emoji': emoji,
        if (iconKey != null) 'icon_key': iconKey,
        if (isActive != null) 'is_active': isActive,
      }),
    ));
    _handleResponse(response);
  }

  /// Delete a reward (admin only)
  ///
  /// The server replies with `deleted: true` when the reward was removed
  /// outright, or `deactivated: true` when it stays in the catalog as
  /// "Inactive" because past redemptions reference it.
  Future<Map<String, dynamic>> deleteReward(int id) async {
    final response = await _withTimeout(http.delete(
      Uri.parse('$baseUrl/api/loyalty/rewards/$id'),
      headers: _adminHeaders,
    ));
    return _handleResponse(response) ?? const {'ok': true};
  }

  /// Redeem a reward with points
  Future<Map<String, dynamic>> redeemReward(int rewardId) async {
    final response = await _withTimeout(http.post(
      Uri.parse('$baseUrl/api/loyalty/redeem'),
      headers: _headers,
      body: jsonEncode({'reward_id': rewardId}),
    ));
    return _handleResponse(response);
  }

  /// Get customer's redemption history
  Future<List<Map<String, dynamic>>> getRedemptions() async {
    final response = await _withTimeout(http.get(
      Uri.parse('$baseUrl/api/loyalty/my-redemptions'),
      headers: _headers,
    ));
    final data = _handleResponse(response);
    return List<Map<String, dynamic>>.from(data as List);
  }

  // ── Missions Endpoints ────────────────────────────────────────────

  /// Active missions with the signed-in customer's live progress.
  /// Each entry: title, description, emoji, target, points_reward,
  /// repeat_interval ('daily' | 'weekly' | 'once'), progress, claimed.
  Future<List<Map<String, dynamic>>> getMissions() async {
    final response = await _withTimeout(http.get(
      Uri.parse('$baseUrl/api/loyalty/missions'),
      headers: _headers,
    ));
    final data = _handleResponse(response);
    return _missionsFromApi(data);
  }

  List<Map<String, dynamic>> _missionsFromApi(Object? data) {
    return (data as List).map((item) {
      final mission = Map<String, dynamic>.from(item as Map);
      mission['iconKey'] =
          (mission['iconKey'] ?? mission['icon_key'] ?? 'auto').toString();
      return mission;
    }).toList();
  }

  /// Claim a completed mission — awards its bonus points server-side.
  /// Returns { points_awarded, balance, tier, ... }.
  Future<Map<String, dynamic>> claimMission(int missionId) async {
    final response = await _withTimeout(http.post(
      Uri.parse('$baseUrl/api/loyalty/missions/$missionId/claim'),
      headers: _headers,
      body: jsonEncode({}),
    ));
    return _handleResponse(response);
  }

  /// Fetch ALL missions including inactive (admin)
  Future<List<Map<String, dynamic>>> getAllMissions() async {
    final response = await _withTimeout(http.get(
      Uri.parse('$baseUrl/api/loyalty/missions/all'),
      headers: _adminHeaders,
    ));
    final data = _handleResponse(response);
    return _missionsFromApi(data);
  }

  /// Create an order-count mission (admin only)
  ///
  /// [repeatInterval] is 'daily' (each day), 'weekly' (Mon–Sun) or 'once'
  /// (all-time, claimable a single time ever).
  Future<Map<String, dynamic>> createMission({
    required String title,
    required String description,
    required int targetOrders,
    required int pointsReward,
    required String repeatInterval,
    String iconKey = 'auto',
    String emoji = '🎯',
  }) async {
    final response = await _withTimeout(http.post(
      Uri.parse('$baseUrl/api/loyalty/missions'),
      headers: _adminHeaders,
      body: jsonEncode({
        'title': title,
        'description': description,
        'metric': 'orders',
        'target': targetOrders,
        'points_reward': pointsReward,
        'repeat_interval': repeatInterval,
        'icon_key': iconKey,
        'emoji': emoji,
      }),
    ));
    return _handleResponse(response);
  }

  /// Update a mission (admin only); pass [isActive] to pause/resume it
  /// without deleting its claim history.
  Future<void> updateMission({
    required int id,
    String? title,
    String? description,
    int? targetOrders,
    int? pointsReward,
    String? repeatInterval,
    String? iconKey,
    String? emoji,
    bool? isActive,
  }) async {
    final response = await _withTimeout(http.put(
      Uri.parse('$baseUrl/api/loyalty/missions/$id'),
      headers: _adminHeaders,
      body: jsonEncode({
        if (title != null) 'title': title,
        if (description != null) 'description': description,
        if (targetOrders != null) 'target': targetOrders,
        if (pointsReward != null) 'points_reward': pointsReward,
        if (repeatInterval != null) 'repeat_interval': repeatInterval,
        if (iconKey != null) 'icon_key': iconKey,
        if (emoji != null) 'emoji': emoji,
        if (isActive != null) 'is_active': isActive,
      }),
    ));
    _handleResponse(response);
  }

  /// Delete a mission (admin only) — removes it and its claim ledger.
  Future<void> deleteMission(int id) async {
    final response = await _withTimeout(http.delete(
      Uri.parse('$baseUrl/api/loyalty/missions/$id'),
      headers: _adminHeaders,
    ));
    _handleResponse(response);
  }

  // ── Admin Customer Endpoints ──────────────────────────────────────

  /// Look up a customer by ID (for QR scan)
  Future<AppUser?> getCustomerById(String id) async {
    final response = await _withTimeout(http.get(
      Uri.parse('$baseUrl/api/customers/$id'),
      headers: _adminHeaders,
    ));
    if (response.statusCode == 404) return null;
    final data = _handleResponse(response);
    return AppUser.fromMap(data['id'].toString(), data);
  }

  /// List/search customers (admin)
  Future<List<AppUser>> getCustomers({String? search, int limit = 100}) async {
    final uri = Uri.parse('$baseUrl/api/customers').replace(queryParameters: {
      if (search != null && search.isNotEmpty) 'search': search,
      'limit': limit.toString(),
    });
    final response = await _withTimeout(http.get(
      uri,
      headers: _adminHeaders,
    ));
    final data = _handleResponse(response);
    return (data as List)
        .map((c) => AppUser.fromMap(c['id'].toString(), c))
        .toList();
  }

  /// Adjust a customer's loyalty points (admin)
  Future<AppUser> adjustCustomerPoints({
    required int customerId,
    required int delta,
    required String reason,
  }) async {
    final response = await _withTimeout(http.post(
      Uri.parse('$baseUrl/api/customers/me/points/adjust'),
      headers: _adminHeaders,
      body: jsonEncode({
        'customer_id': customerId,
        'points': delta,
        'reason': reason,
      }),
    ));
    final data = _handleResponse(response);
    final customerData = data['customer'] as Map<String, dynamic>;
    return AppUser.fromMap(customerData['id'].toString(), customerData);
  }

  // ── Admin Order Endpoints ─────────────────────────────────────────

  /// Get recent orders for admin dashboard
  Future<List<Map<String, dynamic>>> getAdminOrders({int limit = 20}) async {
    final response = await _withTimeout(http.get(
      Uri.parse('$baseUrl/api/orders?limit=$limit'),
      headers: _adminHeaders,
    ));
    final data = _handleResponse(response);
    return List<Map<String, dynamic>>.from(data as List);
  }

  /// Update order status (admin/staff)
  Future<void> updateOrderStatus({
    required String orderId,
    required String status,
  }) async {
    final response = await _withTimeout(http.put(
      Uri.parse('$baseUrl/api/orders/$orderId/status'),
      headers: _adminHeaders,
      body: jsonEncode({'status': status}),
    ));
    _handleResponse(response);
  }
}

/// Exception thrown by POS API calls
class PosApiServiceException implements Exception {
  final String message;
  PosApiServiceException(this.message);
  @override
  String toString() => message;
}
