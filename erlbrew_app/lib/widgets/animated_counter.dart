import 'package:flutter/material.dart';

import 'motion.dart';

/// Animates a number counting up (or down) whenever [value] changes,
/// instead of it just snapping — used for the points balance so
/// earning/redeeming points feels alive.
///
/// [animateFromZero] makes the first paint count up from 0 (the "points
/// earned" moment); afterwards changes tween from the previous value.
class AnimatedCounter extends StatefulWidget {
  final int value;
  final TextStyle? style;
  final bool animateFromZero;

  const AnimatedCounter({
    super.key,
    required this.value,
    this.style,
    this.animateFromZero = false,
  });

  @override
  State<AnimatedCounter> createState() => _AnimatedCounterState();
}

class _AnimatedCounterState extends State<AnimatedCounter> {
  late int _oldValue;

  @override
  void initState() {
    super.initState();
    _oldValue = widget.animateFromZero ? 0 : widget.value;
  }

  @override
  void didUpdateWidget(covariant AnimatedCounter oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.value != widget.value) {
      _oldValue = oldWidget.value;
    }
  }

  @override
  Widget build(BuildContext context) {
    // Count-up is decoration, not information — reduced motion shows the
    // final number immediately.
    if (reduceMotion(context) || _oldValue == widget.value) {
      return Text('${widget.value}', style: widget.style);
    }
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: _oldValue.toDouble(), end: widget.value.toDouble()),
      duration: const Duration(milliseconds: 450),
      curve: Curves.easeOutCubic,
      builder: (context, value, child) {
        return Text('${value.round()}', style: widget.style);
      },
    );
  }
}
