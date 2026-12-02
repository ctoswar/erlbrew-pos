import 'package:flutter_test/flutter_test.dart';

import 'package:erlbrew_app/main.dart';
import 'package:erlbrew_app/screens/login_screen.dart';

void main() {
  testWidgets('App builds and shows the login screen',
      (WidgetTester tester) async {
    await tester.pumpWidget(const ErlbrewApp());

    // The app boots behind an AuthGate: it holds a branded splash until the
    // auth probe settles (which fails fast under the test binding, with no
    // Firebase platform channels), then cross-fades to the login screen.
    // Pump frames until that transition lands instead of asserting on the
    // very first frame.
    for (var i = 0; i < 12 && find.byType(LoginScreen).evaluate().isEmpty; i++) {
      // Advance past the gate's 4s probe timeout (no Firebase platform
      // channels exist under the test binding) plus the crossfade.
      await tester.pump(const Duration(milliseconds: 500));
    }

    expect(find.byType(LoginScreen), findsOneWidget);

    // Sanity-check key login UI is present.
    expect(find.text('Welcome back'), findsOneWidget);
    expect(find.text('Email Address'), findsOneWidget);
    expect(find.text('Password'), findsOneWidget);
    expect(find.text('Log In'), findsOneWidget);
  });
}
