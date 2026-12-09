import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:google_fonts/google_fonts.dart';
import '../theme/app_theme.dart';
import 'motion.dart';

/// A richer primary action button than the default ElevatedButton —
/// dark onyx-to-espresso gradient, a gold hairline border, letter-spaced
/// caps text, and a tactile press-down scale so it feels responsive,
/// not flat. Used for the main call-to-action on login/signup/rewards.
class LuxuryButton extends StatefulWidget {
  final String label;
  final VoidCallback? onPressed;
  final bool loading;
  final IconData? icon;

  const LuxuryButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.loading = false,
    this.icon,
  });

  @override
  State<LuxuryButton> createState() => _LuxuryButtonState();
}

class _LuxuryButtonState extends State<LuxuryButton> {
  bool _pressed = false;

  bool get _disabled => widget.onPressed == null || widget.loading;

  void _setPressed(bool v) {
    if (_disabled) return;
    if (v) {
      // Tactile confirmation on press — the same cue the rest of the app
      // gives on selection.
      unawaited(HapticFeedback.selectionClick());
    }
    setState(() => _pressed = v && !reduceMotion(context));
  }

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return GestureDetector(
      onTapDown: (_) => _setPressed(true),
      onTapUp: (_) => _setPressed(false),
      onTapCancel: () => _setPressed(false),
      onTap: _disabled ? null : widget.onPressed,
      child: AnimatedScale(
        scale: _pressed ? 0.97 : 1,
        duration: motionDuration(context, const Duration(milliseconds: 120)),
        curve: Curves.easeOutCubic,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 150),
          height: 56,
          decoration: BoxDecoration(
            gradient: LinearGradient(
              colors: _disabled
                  ? [palette.mutedInk, palette.mutedInk]
                  : AppColors.onyxGradient,
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
            ),
            borderRadius: BorderRadius.circular(14),
            border: Border.all(
              color: _disabled
                  ? palette.outline.withValues(alpha: 0)
                  : palette.accent.withValues(alpha: _pressed ? 0.85 : 0.6),
              width: 1,
            ),
            boxShadow: _disabled || _pressed
                ? []
                : [
                    BoxShadow(
                      color: palette.ink.withValues(alpha: 0.35),
                      blurRadius: 18,
                      offset: const Offset(0, 8),
                    ),
                  ],
          ),
          alignment: Alignment.center,
          child: widget.loading
              ? SizedBox(
                  height: 22,
                  width: 22,
                  child: CircularProgressIndicator(
                    strokeWidth: 2.4,
                    color: palette.accent,
                  ),
                )
              : Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (widget.icon != null) ...[
                      Icon(widget.icon, color: palette.accent, size: 18),
                      const SizedBox(width: 10),
                    ],
                    Text(
                      widget.label,
                      style: GoogleFonts.quicksand(
                        color: palette.accent,
                        fontWeight: FontWeight.w700,
                        fontSize: 14,
                        letterSpacing: 1.2,
                      ),
                    ),
                  ],
                ),
        ),
      ),
    );
  }
}
