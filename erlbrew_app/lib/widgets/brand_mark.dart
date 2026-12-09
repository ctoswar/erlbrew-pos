import 'package:flutter/material.dart';
import '../theme/app_theme.dart';

/// The café's actual logo lockup, presented like a small framed plaque
/// with a soft gold glow — used wherever the brand needs to make a
/// strong first impression (login hero, splash, etc).
class BrandMark extends StatelessWidget {
  final double width;
  final bool framed;

  const BrandMark({super.key, this.width = 172, this.framed = true});

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    // Decode at roughly the displayed size (× device pixel ratio) instead of
    // full resolution — the logo is used at 148–172 logical px, so decoding a
    // 2000px JPEG on every mount is pure memory and GPU churn.
    final dpr = MediaQuery.maybeDevicePixelRatioOf(context) ?? 2.0;
    final cacheWidth = (width * dpr).round();
    final logo = Image.asset(
      'assets/images/logo.png',
      width: width,
      fit: BoxFit.contain,
      filterQuality: FilterQuality.medium,
      cacheWidth: cacheWidth,
      gaplessPlayback: true,
    );

    if (!framed) return logo;

    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: palette.raisedSurface,
        borderRadius: BorderRadius.circular(26),
        border: Border.all(
          color: palette.accent.withValues(alpha: 0.4),
          width: 1.2,
        ),
        boxShadow: [
          BoxShadow(
            color: palette.accent.withValues(alpha: 0.18),
            blurRadius: 30,
            spreadRadius: 2,
          ),
        ],
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(14),
        child: logo,
      ),
    );
  }
}
