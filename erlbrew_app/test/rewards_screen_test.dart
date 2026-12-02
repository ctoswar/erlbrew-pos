import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:erlbrew_app/models/app_models.dart';
import 'package:erlbrew_app/screens/rewards_screen.dart';
import 'package:erlbrew_app/state/app_state.dart';
import 'package:erlbrew_app/theme/app_theme.dart';

/// Serves a ready-made snapshot so the screen renders without any network.
/// This is the same shape the provider emits once the cache or API responds.
class _FakeRewards extends RewardsNotifier {
  @override
  Future<RewardsData> build() async => RewardsData(
        profile: AppUser(
          id: 'uid-1',
          name: 'Jane Dela Cruz',
          username: 'jane',
          email: 'jane@erlbrew.cafe',
          points: 420,
          tier: 'gold',
        ),
        points: 420,
        tier: 'gold',
        rewards: const [],
        history: const [],
        redemptions: const [],
        missions: const [],
      );
}

void main() {
  testWidgets('rewards header shows the real name and balance, never "Guest"',
      (WidgetTester tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [rewardsProvider.overrideWith(_FakeRewards.new)],
        child: MaterialApp(theme: AppTheme.light, home: const RewardsScreen()),
      ),
    );
    // First frame: the provider resolves synchronously from the fake.
    await tester.pump();

    expect(find.text('Hi, Jane 👋'), findsOneWidget);
    expect(find.text('Guest'), findsNothing);
    expect(find.text('420'), findsOneWidget);
  });
}
