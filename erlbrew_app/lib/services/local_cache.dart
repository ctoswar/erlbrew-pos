import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

/// A very small JSON cache on top of `SharedPreferences` (localStorage on
/// web, UserDefaults / DataStore on native).
///
/// It only exists so a returning visitor can see their profile, points and
/// recent orders on the very first frame instead of a skeleton. Every call is
/// best-effort: private-mode browsers and unavailable storage simply return
/// null and the app falls back to the network.
class LocalCache {
  LocalCache._();

  static Future<void> writeMap(String key, Map<String, dynamic> value) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(key, jsonEncode(value));
    } catch (_) {
      // Cache is an optimisation — never let it break a flow.
    }
  }

  static Future<void> writeList(
    String key,
    List<Map<String, dynamic>> value,
  ) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(key, jsonEncode(value));
    } catch (_) {
      // See writeMap.
    }
  }

  static Future<Map<String, dynamic>?> readMap(String key) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(key);
      if (raw == null) return null;
      final decoded = jsonDecode(raw);
      return decoded is Map<String, dynamic> ? decoded : null;
    } catch (_) {
      return null;
    }
  }

  static Future<List<Map<String, dynamic>>?> readList(String key) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(key);
      if (raw == null) return null;
      final decoded = jsonDecode(raw);
      if (decoded is! List) return null;
      return decoded.whereType<Map<String, dynamic>>().toList();
    } catch (_) {
      return null;
    }
  }

  static Future<void> remove(String key) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove(key);
    } catch (_) {
      // Ignore.
    }
  }
}
