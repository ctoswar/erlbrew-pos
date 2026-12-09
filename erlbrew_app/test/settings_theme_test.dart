import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:erlbrew_app/models/app_models.dart';
import 'package:erlbrew_app/screens/home_shell.dart';
import 'package:erlbrew_app/state/app_state.dart';
import 'package:erlbrew_app/theme/app_theme.dart';
import 'package:erlbrew_app/theme/theme_controller.dart';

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

class _FakePickupOrders extends PickupOrdersNotifier {
  @override
  Future<List<Map<String, dynamic>>> build() async => [];
}

void main() {
  testWidgets('settings sheet surface follows appearance changes', (
    WidgetTester tester,
  ) async {
    SharedPreferences.setMockInitialValues({'erlbrew_theme_mode': 'light'});
    final themeController = ThemeController();
    addTearDown(themeController.dispose);
    await themeController.load();

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          rewardsProvider.overrideWith(_FakeRewards.new),
          pickupOrdersProvider.overrideWith(_FakePickupOrders.new),
          notificationsProvider('').overrideWith((ref) => const Stream.empty()),
        ],
        child: ThemeControllerScope(
          notifier: themeController,
          child: AnimatedBuilder(
            animation: themeController,
            builder: (context, _) => MaterialApp(
              theme: AppTheme.light,
              darkTheme: AppTheme.dark,
              themeMode: themeController.themeMode,
              home: const HomeShell(),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('Profile').last);
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(
      find.text('Settings'),
      250,
      scrollable: find.byType(Scrollable).last,
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Settings'));
    await tester.pumpAndSettle();

    Color sheetSurface() {
      final material = tester.widget<Material>(
        find
            .descendant(
              of: find.byType(BottomSheet),
              matching: find.byType(Material),
            )
            .first,
      );
      return material.color!;
    }

    final lightSurface = sheetSurface();
    final lightSubtitleColor = tester
        .widget<Text>(find.text('Manage your account preferences'))
        .style!
        .color!;
    await tester.tap(find.text('Dark'));
    await tester.pumpAndSettle();

    final darkSurface = sheetSurface();
    final darkSubtitleColor = tester
        .widget<Text>(find.text('Manage your account preferences'))
        .style!
        .color!;
    expect(darkSurface, isNot(lightSurface));
    expect(darkSurface.computeLuminance(),
        lessThan(lightSurface.computeLuminance()));
    expect(darkSubtitleColor, isNot(lightSubtitleColor));
  });
}
