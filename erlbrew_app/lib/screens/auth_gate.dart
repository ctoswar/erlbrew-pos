import 'dart:async';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

import '../services/firebase_auth_service.dart';
import '../services/session_service.dart';
import '../theme/app_theme.dart';
import '../widgets/brand_mark.dart';
import '../widgets/branded_loader.dart';
import '../widgets/motion.dart';
import 'admin/admin_home_shell.dart' deferred as admin_shell;
import 'home_shell.dart';
import 'login_screen.dart';

/// Decides what the app shows before anything else is rendered.
///
/// The splash stays up until BOTH:
///  1. Firebase Auth has emitted its first state (so a restored session is
///     known), and
///  2. the remembered session/profile has been resolved.
///
/// Only then does it cross-fade to the login screen or the app shell. The
/// login form is never mounted underneath a loading overlay, which is what
/// used to make the screen "flash" after a Google redirect.
class AuthGate extends StatefulWidget {
  const AuthGate({super.key});

  @override
  State<AuthGate> createState() => _AuthGateState();
}

enum _AuthPhase { resolving, signedOut, signedIn }

class _AuthGateState extends State<AuthGate> {
  _AuthPhase _phase = _AuthPhase.resolving;
  bool _isAdmin = false;
  bool _precached = false;

  /// Live boot timers. They are cancelled in [dispose] so an unresolved probe
  /// never leaves a pending timer behind (and never keeps the splash up after
  /// the widget is gone).
  final List<Timer> _timers = [];

  @override
  void initState() {
    super.initState();
    unawaited(_resolve());
  }

  @override
  void dispose() {
    for (final timer in _timers) {
      timer.cancel();
    }
    _timers.clear();
    super.dispose();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_precached) return;
    _precached = true;
    // Decode the logo before the splash needs it — no pop-in on first paint.
    unawaited(
      precacheImage(const AssetImage('assets/images/erlbrew_logo.jpg'), context)
          .catchError((_) {}),
    );
  }

  /// Races [future] against a cancellable timeout, so a blocked SDK (adblocker,
  /// private mode, captive portal) degrades to "signed out" instead of pinning
  /// the splash forever. Returns null on timeout / error.
  Future<T?> _bounded<T>(Future<T> future, Duration timeout) {
    final completer = Completer<T?>();
    late final Timer timer;
    timer = Timer(timeout, () {
      if (!completer.isCompleted) completer.complete(null);
    });
    _timers.add(timer);
    future.then(
      (value) {
        timer.cancel();
        if (!completer.isCompleted) completer.complete(value);
      },
      onError: (Object _) {
        timer.cancel();
        if (!completer.isCompleted) completer.complete(null);
      },
    );
    return completer.future;
  }

  Future<void> _resolve() async {
    const probeTimeout = Duration(seconds: 4);
    final firebase = FirebaseAuthService.instance;

    final ready = await _bounded(firebase.ensureFirebaseReady(), probeTimeout);
    if (!mounted) return;

    User? user;
    if (ready == true) {
      // The first event settles "signed in from storage" vs "signed out".
      user = await _bounded<User?>(
        firebase.authStateChanges().first,
        probeTimeout,
      );
      if (!mounted) return;
    }

    if (user == null) {
      _show(_AuthPhase.signedOut);
      return;
    }

    final restored = await SessionService.instance.restore();
    if (!mounted) return;
    if (restored == null) {
      _show(_AuthPhase.signedOut);
      return;
    }

    if (restored.isAdmin) {
      // Admin screens (camera scanner, reports) are the heavy part of the
      // app — load them only for staff, behind the splash.
      await admin_shell.loadLibrary();
      if (!mounted) return;
    }
    _show(_AuthPhase.signedIn, isAdmin: restored.isAdmin);
  }

  void _show(_AuthPhase phase, {bool isAdmin = false}) {
    if (!mounted) return;
    setState(() {
      _phase = phase;
      _isAdmin = isAdmin;
    });
  }

  @override
  Widget build(BuildContext context) {
    return ContentCrossfade(
      duration: const Duration(milliseconds: 320),
      child: switch (_phase) {
        _AuthPhase.resolving => const _AuthSplash(key: ValueKey('splash')),
        _AuthPhase.signedOut => const LoginScreen(key: ValueKey('login')),
        _AuthPhase.signedIn => _isAdmin
            ? admin_shell.AdminHomeShell(key: const ValueKey('admin'))
            : const HomeShell(key: ValueKey('home')),
      },
    );
  }
}

/// Branded boot splash — logo, a breathing gold arc and a warm caption.
/// Shown only while auth resolves; it is removed from the tree afterwards so
/// it costs nothing at runtime.
class _AuthSplash extends StatelessWidget {
  const _AuthSplash({super.key});

  @override
  Widget build(BuildContext context) {
    return const Material(
      color: AppColors.ivory,
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        mainAxisSize: MainAxisSize.min,
        children: [
          BrandMark(width: 150),
          SizedBox(height: 34),
          ErlbrewLoader(
            size: 58,
            label: 'Warming up the café…',
          ),
        ],
      ),
    );
  }
}
