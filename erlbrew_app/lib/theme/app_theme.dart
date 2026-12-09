import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

import '../widgets/page_transitions.dart';

/// Colors used by existing widgets that are not yet theme-aware.
class AppColors {
  static const Color espresso = Color(0xFF2A1D16);
  static const Color onyx = Color(0xFF17110E);
  static const Color coffeeBrown = Color(0xFF76513B);
  static const Color cream = Color(0xFFFFFFFF);
  static const Color ivory = Color(0xFFF8F5F0);
  static const Color latte = Color(0xFFF1E7D7);
  static const Color hairline = Color(0xFFE8DED2);
  static const Color matcha = Color(0xFF4F806A);
  static const Color matchaDark = Color(0xFF35624F);
  static const Color slateGrey = Color(0xFF82766D);
  static const Color gold = Color(0xFFD4A857);
  static const Color goldLight = Color(0xFFF4D8A4);
  static const Color error = Color(0xFFC65D51);
  static const Color success = Color(0xFF4F806A);
  static const Color mist = Color(0xFFE7EFEA);

  static const List<Color> espressoGradient = [
    Color(0xFF5E3E2C),
    Color(0xFF2A1D16),
  ];

  static const List<Color> onyxGradient = [
    Color(0xFF5E3E2C),
    Color(0xFF2A1D16),
  ];

  static BoxShadow softShadow = BoxShadow(
    color: espresso.withValues(alpha: 0.08),
    blurRadius: 28,
    offset: const Offset(0, 14),
  );

  static BoxShadow goldGlow = BoxShadow(
    color: gold.withValues(alpha: 0.18),
    blurRadius: 30,
    spreadRadius: 2,
  );
}

class AppPalette extends ThemeExtension<AppPalette> {
  const AppPalette({
    required this.ink,
    required this.mutedInk,
    required this.accent,
    required this.accentStrong,
    required this.accentSoft,
    required this.positive,
    required this.negative,
    required this.outline,
    required this.surface,
    required this.raisedSurface,
    required this.onAccent,
    required this.onDarkSurface,
    required this.qrSurface,
  });

  final Color ink;
  final Color mutedInk;
  final Color accent;
  final Color accentStrong;
  final Color accentSoft;
  final Color positive;
  final Color negative;
  final Color outline;
  final Color surface;
  final Color raisedSurface;
  final Color onAccent;
  final Color onDarkSurface;
  final Color qrSurface;

  @override
  AppPalette copyWith({
    Color? ink,
    Color? mutedInk,
    Color? accent,
    Color? accentStrong,
    Color? accentSoft,
    Color? positive,
    Color? negative,
    Color? outline,
    Color? surface,
    Color? raisedSurface,
    Color? onAccent,
    Color? onDarkSurface,
    Color? qrSurface,
  }) =>
      AppPalette(
        ink: ink ?? this.ink,
        mutedInk: mutedInk ?? this.mutedInk,
        accent: accent ?? this.accent,
        accentStrong: accentStrong ?? this.accentStrong,
        accentSoft: accentSoft ?? this.accentSoft,
        positive: positive ?? this.positive,
        negative: negative ?? this.negative,
        outline: outline ?? this.outline,
        surface: surface ?? this.surface,
        raisedSurface: raisedSurface ?? this.raisedSurface,
        onAccent: onAccent ?? this.onAccent,
        onDarkSurface: onDarkSurface ?? this.onDarkSurface,
        qrSurface: qrSurface ?? this.qrSurface,
      );

  @override
  AppPalette lerp(ThemeExtension<AppPalette>? other, double t) {
    if (other is! AppPalette) return this;
    return AppPalette(
      ink: Color.lerp(ink, other.ink, t)!,
      mutedInk: Color.lerp(mutedInk, other.mutedInk, t)!,
      accent: Color.lerp(accent, other.accent, t)!,
      accentStrong: Color.lerp(accentStrong, other.accentStrong, t)!,
      accentSoft: Color.lerp(accentSoft, other.accentSoft, t)!,
      positive: Color.lerp(positive, other.positive, t)!,
      negative: Color.lerp(negative, other.negative, t)!,
      outline: Color.lerp(outline, other.outline, t)!,
      surface: Color.lerp(surface, other.surface, t)!,
      raisedSurface: Color.lerp(raisedSurface, other.raisedSurface, t)!,
      onAccent: Color.lerp(onAccent, other.onAccent, t)!,
      onDarkSurface: Color.lerp(onDarkSurface, other.onDarkSurface, t)!,
      qrSurface: Color.lerp(qrSurface, other.qrSurface, t)!,
    );
  }
}

extension AppPaletteContext on BuildContext {
  AppPalette get palette => Theme.of(this).extension<AppPalette>()!;
}

class AppTheme {
  static ThemeData get light {
    const palette = AppPalette(
      ink: Color(0xFF2A1D16),
      mutedInk: Color(0xFF74675E),
      accent: Color(0xFFD4A857),
      accentStrong: Color(0xFF8A5A24),
      accentSoft: Color(0xFFF3E7CE),
      positive: Color(0xFF35624F),
      negative: Color(0xFFB5473F),
      outline: Color(0xFFE8DED2),
      surface: Color(0xFFF8F5F0),
      raisedSurface: Color(0xFFFFFFFF),
      onAccent: Color(0xFF21170D),
      onDarkSurface: Color(0xFFF9F2E7),
      qrSurface: Color(0xFFFFFFFF),
    );
    final base = ThemeData(
      useMaterial3: true,
      colorScheme: ColorScheme.fromSeed(
        seedColor: AppColors.gold,
        brightness: Brightness.light,
      ).copyWith(
        primary: AppColors.coffeeBrown,
        onPrimary: Colors.white,
        secondary: AppColors.gold,
        onSecondary: palette.onAccent,
        surface: palette.surface,
        onSurface: palette.ink,
        error: AppColors.error,
      ),
    );

    return _build(base, palette, Brightness.light);
  }

  static ThemeData get dark {
    const palette = AppPalette(
      ink: Color(0xFFF2EDE6),
      mutedInk: Color(0xFFB7AAA0),
      accent: Color(0xFFD4A857),
      accentStrong: Color(0xFFE0B968),
      accentSoft: Color(0xFF332819),
      positive: Color(0xFF8CC7A4),
      negative: Color(0xFFFF8A80),
      outline: Color(0xFF493A2D),
      surface: Color(0xFF0F0D0B),
      raisedSurface: Color(0xFF1A1614),
      onAccent: Color(0xFF21170D),
      onDarkSurface: Color(0xFFF9F2E7),
      qrSurface: Color(0xFFFFFFFF),
    );
    final base = ThemeData(
      useMaterial3: true,
      colorScheme: ColorScheme.fromSeed(
        seedColor: AppColors.gold,
        brightness: Brightness.dark,
      ).copyWith(
        primary: AppColors.gold,
        onPrimary: palette.onAccent,
        secondary: AppColors.gold,
        onSecondary: palette.onAccent,
        surface: palette.raisedSurface,
        onSurface: palette.ink,
        error: palette.negative,
      ),
    );

    return _build(base, palette, Brightness.dark);
  }

  static ThemeData _build(
    ThemeData base,
    AppPalette palette,
    Brightness brightness,
  ) {
    final textTheme = GoogleFonts.manropeTextTheme(base.textTheme).apply(
      bodyColor: palette.ink,
      displayColor: palette.ink,
    );
    final isDark = brightness == Brightness.dark;

    return base.copyWith(
      brightness: brightness,
      extensions: [palette],
      scaffoldBackgroundColor: palette.surface,
      visualDensity: VisualDensity.standard,
      textTheme: textTheme.copyWith(
        displayLarge: GoogleFonts.playfairDisplay(
          fontSize: 34,
          fontWeight: FontWeight.w700,
          letterSpacing: -0.5,
          color: palette.ink,
        ),
        displayMedium: GoogleFonts.playfairDisplay(
          fontSize: 29,
          fontWeight: FontWeight.w700,
          letterSpacing: -0.4,
          color: palette.ink,
        ),
        titleLarge: GoogleFonts.playfairDisplay(
          fontSize: 23,
          fontWeight: FontWeight.w600,
          color: palette.ink,
        ),
        titleMedium: GoogleFonts.manrope(
          fontSize: 16,
          fontWeight: FontWeight.w700,
          color: palette.ink,
        ),
        bodyMedium: GoogleFonts.manrope(
          fontSize: 14,
          height: 1.45,
          color: palette.ink,
        ),
      ),
      appBarTheme: AppBarTheme(
        backgroundColor: palette.surface,
        foregroundColor: palette.ink,
        elevation: 0,
        centerTitle: false,
        scrolledUnderElevation: 0,
        surfaceTintColor: Colors.transparent,
        titleSpacing: 20,
        titleTextStyle: GoogleFonts.manrope(
          fontSize: 24,
          fontWeight: FontWeight.w700,
          letterSpacing: -0.2,
          color: palette.ink,
        ),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: palette.accentStrong,
          foregroundColor: isDark ? palette.onAccent : Colors.white,
          minimumSize: const Size.fromHeight(56),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
          ),
          textStyle: GoogleFonts.manrope(
            fontSize: 15,
            fontWeight: FontWeight.w700,
            letterSpacing: 0.2,
          ),
          elevation: 0,
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: palette.ink,
          side: BorderSide(color: palette.outline, width: 1.2),
          minimumSize: const Size.fromHeight(54),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
          ),
          textStyle: GoogleFonts.manrope(
            fontSize: 15,
            fontWeight: FontWeight.w700,
            letterSpacing: 0.2,
          ),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: palette.raisedSurface,
        isDense: true,
        contentPadding:
            const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: BorderSide(color: palette.outline),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: BorderSide(color: palette.outline),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: BorderSide(color: palette.accentStrong, width: 1.5),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: BorderSide(color: palette.negative, width: 1.2),
        ),
        focusedErrorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: BorderSide(color: palette.negative, width: 1.5),
        ),
        labelStyle: GoogleFonts.manrope(color: palette.mutedInk, fontSize: 13),
        floatingLabelStyle: GoogleFonts.manrope(
          color: palette.accentStrong,
          fontWeight: FontWeight.w600,
          fontSize: 13,
        ),
        prefixIconColor: palette.mutedInk,
        suffixIconColor: palette.mutedInk,
      ),
      cardTheme: CardThemeData(
        color: palette.raisedSurface,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(22),
          side: BorderSide(color: palette.outline),
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        height: 78,
        elevation: 0,
        backgroundColor: palette.raisedSurface,
        surfaceTintColor: Colors.transparent,
        indicatorColor: palette.accentSoft,
        labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
        labelTextStyle: WidgetStateProperty.resolveWith((states) {
          final selected = states.contains(WidgetState.selected);
          return GoogleFonts.manrope(
            fontSize: 11,
            fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
            letterSpacing: 0.1,
            color: selected ? palette.ink : palette.mutedInk,
          );
        }),
        iconTheme: WidgetStateProperty.resolveWith((states) {
          final selected = states.contains(WidgetState.selected);
          return IconThemeData(
            color: selected ? palette.accentStrong : palette.mutedInk,
            size: selected ? 22 : 21,
          );
        }),
      ),
      snackBarTheme: SnackBarThemeData(
        backgroundColor: isDark ? palette.raisedSurface : AppColors.onyx,
        contentTextStyle: GoogleFonts.manrope(
          color: isDark ? palette.ink : Colors.white,
        ),
        behavior: SnackBarBehavior.fixed,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
        ),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: palette.raisedSurface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(22),
          side: BorderSide(color: palette.outline),
        ),
        titleTextStyle: GoogleFonts.manrope(
          fontSize: 20,
          fontWeight: FontWeight.w700,
          color: palette.ink,
        ),
        contentTextStyle: GoogleFonts.manrope(
          fontSize: 14,
          color: palette.mutedInk,
        ),
      ),
      chipTheme: ChipThemeData(
        backgroundColor: palette.accentSoft,
        labelStyle: GoogleFonts.manrope(
          fontSize: 12,
          fontWeight: FontWeight.w600,
          color: palette.ink,
        ),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(20),
          side: BorderSide.none,
        ),
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      ),
      dividerTheme: DividerThemeData(color: palette.outline, thickness: 1),
      floatingActionButtonTheme: FloatingActionButtonThemeData(
        backgroundColor: palette.accentStrong,
        foregroundColor: isDark ? palette.onAccent : Colors.white,
        elevation: 2,
      ),
      pageTransitionsTheme: const PageTransitionsTheme(
        builders: {
          TargetPlatform.android: SharedAxisPageTransitionsBuilder(),
          TargetPlatform.iOS: SharedAxisPageTransitionsBuilder(),
          TargetPlatform.macOS: SharedAxisPageTransitionsBuilder(),
          TargetPlatform.windows: SharedAxisPageTransitionsBuilder(),
          TargetPlatform.linux: SharedAxisPageTransitionsBuilder(),
          TargetPlatform.fuchsia: SharedAxisPageTransitionsBuilder(),
        },
      ),
    );
  }
}
