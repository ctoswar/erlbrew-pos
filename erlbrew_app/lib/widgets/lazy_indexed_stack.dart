import 'package:flutter/material.dart';

import 'motion.dart';

/// An [IndexedStack] that builds its children lazily: a tab is only
/// mounted the first time it becomes visible, then stays alive so state
/// and scroll position survive. Avoids the "all tabs fire at once"
/// stampede on startup (six admin screens used to request data on every
/// login).
///
/// Switching tabs plays a fade-through: the outgoing tab fades out over the
/// first 30% of the animation, the content swaps while it is invisible, then
/// the incoming tab fades and scales in. This is the Material
/// `FadeThroughTransition` timing, implemented on a single controller so the
/// tabs themselves never rebuild — `FadeThroughTransition` needs two children
/// mounted at once, which would defeat the whole point of keeping state.
///
/// Pass `isActive: index == current` to screens with cameras or other
/// live resources — they only get constructed when first visited, and
/// their [didUpdateWidget] keeps the resource in check afterwards.
class LazyIndexedStack extends StatefulWidget {
  final int index;
  final List<Widget> children;
  final Duration duration;

  const LazyIndexedStack({
    super.key,
    required this.index,
    required this.children,
    this.duration = const Duration(milliseconds: 250),
  });

  @override
  State<LazyIndexedStack> createState() => _LazyIndexedStackState();
}

class _LazyIndexedStackState extends State<LazyIndexedStack>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: widget.duration,
    value: 1,
  );

  /// Fade-through timing: out over 0 – 30%, in over 30% – 100%.
  late final Animation<double> _fadeOut = TweenSequence<double>([
    TweenSequenceItem(
      tween: Tween(begin: 1.0, end: 0.0)
          .chain(CurveTween(curve: Curves.easeInCubic)),
      weight: 30,
    ),
    TweenSequenceItem(tween: ConstantTween(0.0), weight: 70),
  ]).animate(_controller);

  late final Animation<double> _fadeIn = TweenSequence<double>([
    TweenSequenceItem(tween: ConstantTween(0.0), weight: 30),
    TweenSequenceItem(
      tween: Tween(begin: 0.0, end: 1.0)
          .chain(CurveTween(curve: Curves.easeOutCubic)),
      weight: 70,
    ),
  ]).animate(_controller);

  /// Highest index ever visited — everything up to here is built & alive.
  late int _maxVisited = widget.index;

  /// What is actually painted; lags [widget.index] by the fade-out phase.
  late int _displayIndex = widget.index;

  @override
  void initState() {
    super.initState();
    _controller.addListener(_swapInTheDark);
  }

  void _swapInTheDark() {
    if (_displayIndex == widget.index) return;
    if (_controller.value >= 0.3) {
      setState(() => _displayIndex = widget.index);
    }
  }

  @override
  void didUpdateWidget(covariant LazyIndexedStack oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.index != widget.index) {
      if (widget.index > _maxVisited) _maxVisited = widget.index;
      if (reduceMotion(context)) {
        _displayIndex = widget.index;
        _controller.value = 1;
      } else {
        _controller.forward(from: 0);
      }
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return RepaintBoundary(
      child: AnimatedBuilder(
        animation: _controller,
        builder: (context, child) {
          final showingTarget = _displayIndex == widget.index;
          final opacity =
              _controller.isAnimating && !showingTarget ? _fadeOut : _fadeIn;
          return FadeTransition(
            opacity: opacity,
            child: SlideTransition(
              position: Tween<Offset>(
                begin: const Offset(0, 0.008),
                end: Offset.zero,
              ).animate(_fadeIn),
              child: child,
            ),
          );
        },
        // Built once per index change, not per animation tick, so tab content
        // is never rebuilt by the transition.
        child: IndexedStack(
          index: _displayIndex,
          children: [
            // Not-yet-visited tabs stay out of the widget tree entirely
            // (a zero-cost box); visited ones are kept mounted forever.
            for (var i = 0; i < widget.children.length; i++)
              i <= _maxVisited ? widget.children[i] : const SizedBox.shrink(),
          ],
        ),
      ),
    );
  }
}
