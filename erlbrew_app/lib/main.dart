import 'dart:async';

import 'package:flutter/foundation.dart' show kIsWeb, visibleForTesting;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'legal/legal_documents.dart';
import 'screens/auth_gate.dart';
import 'screens/legal_screen.dart';
import 'services/pos_api_service.dart';
import 'theme/app_theme.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  // Load the native POS session off the first frame — on web this is a no-op
  // (the session is re-established from Firebase in AuthGate).
  unawaited(_warmUp());
  runApp(const ErlbrewApp());
}

Future<void> _warmUp() async {
  try {
    await PosApiService.instance.init();
  } catch (_) {
    // Storage unavailable — sign-in still works, it just won't pre-fill.
  }
}

class ErlbrewApp extends StatefulWidget {
  const ErlbrewApp({super.key, this.forceCookieNotice = false});

  /// Test-only escape hatch: the first-visit cookie notice is web-only
  /// (browser cookies/local storage), so widget tests run on non-web need
  /// this to exercise the notice UI.
  @visibleForTesting
  final bool forceCookieNotice;

  @override
  State<ErlbrewApp> createState() => _ErlbrewAppState();
}

class _ErlbrewAppState extends State<ErlbrewApp> {
  bool _cookieNotice = false;

  static const String _cookieConsentKey = 'erlbrew_cookie_notice_v1';

  @override
  void initState() {
    super.initState();
    unawaited(_checkCookieNotice());
  }

  /// Web only: show the cookie / local-storage notice on first visit
  /// until the user accepts. Native builds use device secure storage,
  /// not browser cookies, so they skip the banner.
  Future<void> _checkCookieNotice() async {
    if (!(kIsWeb || widget.forceCookieNotice)) return;
    try {
      final prefs = await SharedPreferences.getInstance();
      if (prefs.getBool(_cookieConsentKey) != true && mounted) {
        setState(() => _cookieNotice = true);
      }
    } catch (_) {
      // Storage unavailable (private mode) — don't nag, just skip.
    }
  }

  Future<void> _acceptCookieNotice() async {
    setState(() => _cookieNotice = false);
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setBool(_cookieConsentKey, true);
    } catch (_) {
      // Best effort — if persisting fails the notice may reappear.
    }
  }

  @override
  Widget build(BuildContext context) {
    // The ProviderScope lives here (not in main()) so the whole app — and any
    // widget test that pumps `ErlbrewApp` directly — always has its providers.
    return ProviderScope(
      child: MaterialApp(
        title: 'Erlbrew Café',
        debugShowCheckedModeBanner: false,
        theme: AppTheme.light,
        // Builder: the cookie notice's "Learn more" navigates from the root
        // Stack, so it must use a context that is BELOW the app's Navigator.
        // The State's own build context sits above MaterialApp's Navigator
        // and would make Navigator.of throw (the tap silently does nothing
        // on web).
        home: Builder(
          builder: (navigatorContext) => Stack(
            children: [
              const AuthGate(),
              // First-visit cookie / storage notice (web only) — sits above
              // the gate so a slow boot can't keep it hidden.
              if (_cookieNotice)
                Positioned(
                  left: 16,
                  right: 16,
                  bottom: 16,
                  child: _CookieNotice(
                    onAccept: _acceptCookieNotice,
                    onLearnMore: () =>
                        LegalScreen.show(navigatorContext, doc: LegalDoc.cookies),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// First-visit cookie / local-storage notice (web only). Accepting is
/// remembered in SharedPreferences so it only ever shows once per browser.
class _CookieNotice extends StatelessWidget {
  final VoidCallback onAccept;
  final VoidCallback onLearnMore;

  const _CookieNotice({required this.onAccept, required this.onLearnMore});

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.white,
      elevation: 10,
      shadowColor: AppColors.espresso.withValues(alpha: 0.25),
      borderRadius: BorderRadius.circular(16),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 10),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Row(
              children: [
                Icon(Icons.cookie_outlined,
                    size: 20, color: AppColors.coffeeBrown),
                SizedBox(width: 10),
                Expanded(
                  child: Text(
                    'We use cookies and local storage to keep you signed in '
                    'and remember your preferences — never for ads.',
                    style: TextStyle(
                      color: AppColors.slateGrey,
                      fontSize: 12,
                      height: 1.45,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                TextButton(
                  onPressed: onLearnMore,
                  child: const Text('Learn more'),
                ),
                const SizedBox(width: 8),
                FilledButton(
                  style: FilledButton.styleFrom(
                    backgroundColor: AppColors.matcha,
                  ),
                  onPressed: onAccept,
                  child: const Text('Got it'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
