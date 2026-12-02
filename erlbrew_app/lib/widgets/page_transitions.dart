import 'package:animations/animations.dart';
import 'package:flutter/material.dart';

import 'motion.dart';

/// Fade-through page route: the incoming screen fades in while drifting
/// up a few pixels and unscaling from 97% — calm and premium, a nice
/// contrast to the default horizontal slide. Use it for the big jumps
/// (login → app shell, logout, deep screens you "open" rather than
/// "walk sideways into").
class FadeThroughRoute<T> extends PageRouteBuilder<T> {
  FadeThroughRoute({
    required Widget page,
    super.settings,
  }) : super(
          transitionDuration: const Duration(milliseconds: 340),
          reverseTransitionDuration: const Duration(milliseconds: 240),
          pageBuilder: (_, __, ___) => page,
          transitionsBuilder: (context, animation, __, child) {
            if (reduceMotion(context)) return child;
            final curved = CurvedAnimation(
              parent: animation,
              curve: Curves.easeOutCubic,
              reverseCurve: Curves.easeInCubic,
            );
            return FadeTransition(
              opacity: curved,
              child: ScaleTransition(
                scale: Tween(begin: 0.965, end: 1.0).animate(curved),
                child: SlideTransition(
                  position: Tween<Offset>(
                    begin: const Offset(0, 0.025),
                    end: Offset.zero,
                  ).animate(curved),
                  child: child,
                ),
              ),
            );
          },
        );
}

/// Material-style shared-axis route: the outgoing page slides away and fades
/// while the incoming page slides in from the same direction. Used for every
/// detail push (QR, notifications, legal, signup) so navigation reads as one
/// continuous surface instead of a stack of unrelated screens.
class SharedAxisRoute<T> extends PageRouteBuilder<T> {
  SharedAxisRoute({
    required Widget page,
    this.transitionType = SharedAxisTransitionType.horizontal,
    super.settings,
  }) : super(
          transitionDuration: const Duration(milliseconds: 320),
          reverseTransitionDuration: const Duration(milliseconds: 260),
          pageBuilder: (_, __, ___) => page,
          transitionsBuilder: (context, animation, secondaryAnimation, child) {
            if (reduceMotion(context)) return child;
            return SharedAxisTransition(
              animation: animation,
              secondaryAnimation: secondaryAnimation,
              transitionType: transitionType,
              child: child,
            );
          },
        );

  final SharedAxisTransitionType transitionType;
}

/// Convenience for `Navigator.pushReplacement(Navigator(...))`-style calls.
Route<T> fadeThrough<T>(Widget page) => FadeThroughRoute<T>(page: page);

/// Convenience for plain pushes.
Route<T> sharedAxis<T>(Widget page) => SharedAxisRoute<T>(page: page);

/// Global [PageTransitionsTheme] builder so plain `MaterialPageRoute` pushes
/// (and anything that does not pick a route explicitly) also use shared axis.
class SharedAxisPageTransitionsBuilder extends PageTransitionsBuilder {
  const SharedAxisPageTransitionsBuilder();

  @override
  Widget buildTransitions<T>(
    PageRoute<T>? route,
    BuildContext? context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) {
    if (context != null && reduceMotion(context)) return child;
    return SharedAxisTransition(
      animation: animation,
      secondaryAnimation: secondaryAnimation,
      transitionType: SharedAxisTransitionType.horizontal,
      child: child,
    );
  }
}
