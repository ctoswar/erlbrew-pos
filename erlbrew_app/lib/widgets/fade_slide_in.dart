import 'dart:async';

import 'package:flutter/material.dart';

/// Fades and slides its child in from below. Give each item in a list
/// an increasing [delay] (e.g. `Duration(milliseconds: i * 60)`) to get
/// a staggered reveal instead of everything popping in at once.
class FadeSlideIn extends StatefulWidget {
  final Widget child;
  final Duration delay;
  final Duration duration;

  const FadeSlideIn({
    super.key,
    required this.child,
    this.delay = Duration.zero,
    this.duration = const Duration(milliseconds: 420),
  });

  @override
  State<FadeSlideIn> createState() => _FadeSlideInState();
}

class _FadeSlideInState extends State<FadeSlideIn>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;
  late final Animation<double> _fade;
  late final Animation<Offset> _slide;
  Timer? _delayTimer;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(vsync: this, duration: widget.duration);
    _fade = CurvedAnimation(parent: _controller, curve: Curves.easeOutCubic);
    _slide = Tween<Offset>(begin: const Offset(0, 0.06), end: Offset.zero)
        .animate(_fade);
    if (widget.delay == Duration.zero) {
      _controller.forward();
    } else {
      _delayTimer = Timer(widget.delay, () {
        if (mounted) _controller.forward();
      });
    }
  }

  @override
  void dispose() {
    _delayTimer?.cancel();
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    // Respect "prefers-reduced-motion": skip the entrance entirely.
    if (MediaQuery.maybeDisableAnimationsOf(context) ?? false) {
      return widget.child;
    }
    return FadeTransition(
      opacity: _fade,
      child: SlideTransition(position: _slide, child: widget.child),
    );
  }
}

/// Pre-capped stagger for [FadeSlideIn] lists. Without it, a delay like
/// `index * 60ms` leaves item #20 waiting 1.2s to appear — the list feels
/// broken, not animated. The first [maxItems] items stagger by [step];
/// anything deeper uses the last (near-instant) delay.
Duration fadeStagger(
  int index, {
  Duration step = const Duration(milliseconds: 55),
  int maxItems = 6,
}) {
  final capped = index < maxItems ? index : maxItems;
  return step * capped;
}
