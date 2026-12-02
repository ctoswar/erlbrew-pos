import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_animate/flutter_animate.dart';
/// Whether the OS / browser asked for reduced motion. Every animation in the
/// app funnels through here so "prefers-reduced-motion" is honoured instead of
/// being ignored by hand-rolled controllers.
bool reduceMotion(BuildContext context) =>
    MediaQuery.maybeDisableAnimationsOf(context) ?? false;

/// Clamps a duration to zero when reduced motion is on.
Duration motionDuration(BuildContext context, Duration duration) =>
    reduceMotion(context) ? Duration.zero : duration;

/// Tactile press feedback: scales the child to 0.97 while a pointer is down
/// and fires a selection haptic. Uses [Listener] (not a gesture recognizer) so
/// the wrapped button still receives its own taps untouched.
class PressableScale extends StatefulWidget {
  const PressableScale({
    super.key,
    required this.child,
    this.haptic = true,
    this.scale = 0.97,
  });

  final Widget child;
  final bool haptic;
  final double scale;

  @override
  State<PressableScale> createState() => _PressableScaleState();
}

class _PressableScaleState extends State<PressableScale> {
  bool _pressed = false;

  void _setPressed(bool value) {
    if (_pressed == value) return;
    setState(() => _pressed = value);
    if (value && widget.haptic) {
      unawaited(HapticFeedback.selectionClick());
    }
  }

  @override
  Widget build(BuildContext context) {
    final shrink = _pressed && !reduceMotion(context);
    return Listener(
      onPointerDown: (_) => _setPressed(true),
      onPointerUp: (_) => _setPressed(false),
      onPointerCancel: (_) => _setPressed(false),
      child: AnimatedScale(
        scale: shrink ? widget.scale : 1,
        duration: motionDuration(context, const Duration(milliseconds: 120)),
        curve: Curves.easeOutCubic,
        child: widget.child,
      ),
    );
  }
}

/// A quick 1 → 0.92 → 1.04 → 1 pop for "Add" style controls. Driven by a
/// [Listener] (pointer down) rather than a tap recognizer, so the wrapped
/// button still receives its own tap — the bounce is pure feedback, and it
/// fires on press the way a physical key does.
class BounceTap extends StatefulWidget {
  const BounceTap({
    super.key,
    required this.child,
    this.haptic = true,
  });

  final Widget child;
  final bool haptic;

  @override
  State<BounceTap> createState() => _BounceTapState();
}

class _BounceTapState extends State<BounceTap>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 240),
  );

  late final Animation<double> _scale = TweenSequence<double>([
    TweenSequenceItem(tween: Tween(begin: 1.0, end: 0.92), weight: 30),
    TweenSequenceItem(
      tween: Tween(begin: 0.92, end: 1.04)
          .chain(CurveTween(curve: Curves.easeOutCubic)),
      weight: 35,
    ),
    TweenSequenceItem(
      tween: Tween(begin: 1.04, end: 1.0)
          .chain(CurveTween(curve: Curves.easeInOut)),
      weight: 35,
    ),
  ]).animate(_controller);

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _press(PointerDownEvent _) {
    if (!reduceMotion(context)) {
      _controller.forward(from: 0);
    }
    if (widget.haptic) {
      unawaited(HapticFeedback.selectionClick());
    }
  }

  @override
  Widget build(BuildContext context) {
    return Listener(
      onPointerDown: _press,
      child: ScaleTransition(scale: _scale, child: widget.child),
    );
  }
}

/// Staggered fade + slide entrance for list rows (flutter_animate under the
/// hood). The delay is capped at 8 steps so long lists never feel broken, and
/// collapses to zero with reduced motion.
class StaggeredEntrance extends StatelessWidget {
  const StaggeredEntrance({
    super.key,
    required this.index,
    required this.child,
    this.step = const Duration(milliseconds: 50),
    this.offset = 0.06,
  });

  final int index;
  final Widget child;
  final Duration step;
  final double offset;

  @override
  Widget build(BuildContext context) {
    final duration = motionDuration(context, const Duration(milliseconds: 260));
    if (duration == Duration.zero) return child;
    final delay = step * index.clamp(0, 8);
    return child
        .animate()
        .fadeIn(duration: duration, delay: delay, curve: Curves.easeOutCubic)
        .slideY(
          begin: offset,
          end: 0,
          duration: duration,
          delay: delay,
          curve: Curves.easeOutCubic,
        );
  }
}

/// Skeleton → content crossfade. Both states must be keyed so the switcher
/// knows they are different children.
class ContentCrossfade extends StatelessWidget {
  const ContentCrossfade({
    super.key,
    required this.child,
    this.duration = const Duration(milliseconds: 250),
  });

  final Widget child;
  final Duration duration;

  @override
  Widget build(BuildContext context) {
    return AnimatedSwitcher(
      duration: motionDuration(context, duration),
      switchInCurve: Curves.easeOutCubic,
      switchOutCurve: Curves.easeInCubic,
      layoutBuilder: (currentChild, previousChildren) => Stack(
        alignment: Alignment.topCenter,
        children: [
          ...previousChildren,
          if (currentChild != null) currentChild,
        ],
      ),
      child: child,
    );
  }
}
