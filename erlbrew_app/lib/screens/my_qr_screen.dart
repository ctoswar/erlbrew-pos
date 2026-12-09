import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:qr_flutter/qr_flutter.dart';
import '../services/pos_api_service.dart';
import '../theme/app_theme.dart';
import '../widgets/fade_slide_in.dart';

/// Shown to the customer at checkout so the barista can scan it and
/// award points. Encodes just enough to identify the account —
/// swap the payload for a signed token from your real backend later.
class MyQrScreen extends StatelessWidget {
  const MyQrScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final user = PosApiService.instance.currentCustomer;
    if (user == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('My QR Code')),
        body: const Center(child: Text('Please log in to view your QR code.')),
      );
    }

    final payload = jsonEncode({
      'type': 'erlbrew_customer',
      'id': user.id,
      'name': user.name,
    });

    return Scaffold(
      appBar: AppBar(title: const Text('My QR Code')),
      body: Center(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 32),
          child: FadeSlideIn(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  'Show this at the counter',
                  style: Theme.of(context).textTheme.titleLarge,
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 6),
                Text(
                  'The barista scans this to add your points',
                  style: TextStyle(color: palette.mutedInk, fontSize: 13),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 32),
                TweenAnimationBuilder<double>(
                  tween: Tween(begin: 0, end: 1),
                  duration: const Duration(milliseconds: 550),
                  curve: Curves.easeOutBack,
                  builder: (context, t, child) =>
                      Transform.scale(scale: t, child: child),
                  child: Container(
                    padding: const EdgeInsets.all(20),
                    decoration: BoxDecoration(
                      color: palette.raisedSurface,
                      borderRadius: BorderRadius.circular(24),
                      boxShadow: [
                        BoxShadow(
                          color: palette.ink.withValues(alpha: 0.08),
                          blurRadius: 28,
                          offset: const Offset(0, 14),
                        ),
                      ],
                      border: Border.all(color: palette.accentSoft),
                    ),
                    child: QrImageView(
                      data: payload,
                      size: 220,
                      backgroundColor: palette.qrSurface,
                      eyeStyle: QrEyeStyle(
                        eyeShape: QrEyeShape.square,
                        color: palette.onAccent,
                      ),
                      dataModuleStyle: QrDataModuleStyle(
                        dataModuleShape: QrDataModuleShape.square,
                        color: palette.onAccent,
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 20),
                Text(
                  user.name,
                  style: const TextStyle(
                      fontWeight: FontWeight.w700, fontSize: 16),
                ),
                Text(
                  user.email,
                  style: TextStyle(color: palette.mutedInk, fontSize: 12.5),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
