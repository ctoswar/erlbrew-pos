import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../theme/app_theme.dart';
import 'motion.dart';

class IosTabBarItem {
  final IconData icon;
  final String label;

  const IosTabBarItem({required this.icon, required this.label});
}

class IosTabBar extends StatelessWidget {
  final int selectedIndex;
  final ValueChanged<int> onSelected;
  final List<IosTabBarItem> items;

  const IosTabBar({
    super.key,
    required this.selectedIndex,
    required this.onSelected,
    required this.items,
  });

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: palette.raisedSurface.withValues(alpha: 0.97),
        border: Border(top: BorderSide(color: palette.outline)),
        boxShadow: [
          BoxShadow(
            color: palette.ink.withValues(alpha: 0.06),
            blurRadius: 12,
            offset: const Offset(0, -4),
          ),
        ],
      ),
      child: SafeArea(
        top: false,
        minimum: const EdgeInsets.fromLTRB(12, 8, 12, 8),
        child: LayoutBuilder(
          builder: (context, constraints) {
            final itemWidth = items.isEmpty
                ? constraints.maxWidth
                : constraints.maxWidth / items.length;
            return Stack(
              children: [
                // One pill that slides between tabs instead of a background
                // that pops on and off each item.
                AnimatedPositioned(
                  duration: motionDuration(
                    context,
                    const Duration(milliseconds: 260),
                  ),
                  curve: Curves.easeOutCubic,
                  left: itemWidth * selectedIndex + 3,
                  width: itemWidth - 6,
                  top: 6,
                  bottom: 6,
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      color: palette.accentSoft,
                      borderRadius: BorderRadius.all(Radius.circular(18)),
                      border: Border.fromBorderSide(
                        BorderSide(
                            color: palette.positive.withValues(alpha: 0.18)),
                      ),
                    ),
                  ),
                ),
                Row(
                  children: [
                    for (var i = 0; i < items.length; i++)
                      Expanded(
                        child: _IosTab(
                          item: items[i],
                          selected: selectedIndex == i,
                          onTap: () {
                            if (selectedIndex != i) {
                              unawaited(HapticFeedback.selectionClick());
                            }
                            onSelected(i);
                          },
                        ),
                      ),
                  ],
                ),
              ],
            );
          },
        ),
      ),
    );
  }
}

class _IosTab extends StatelessWidget {
  final IosTabBarItem item;
  final bool selected;
  final VoidCallback onTap;

  const _IosTab({
    required this.item,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Semantics(
      button: true,
      selected: selected,
      label: item.label,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(18),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 7, horizontal: 3),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TweenAnimationBuilder<double>(
                tween: Tween(begin: 0, end: selected ? 1 : 0),
                duration: motionDuration(
                  context,
                  const Duration(milliseconds: 200),
                ),
                curve: Curves.easeOutCubic,
                builder: (context, t, _) => Icon(
                  item.icon,
                  size: 21 + t * 1.5,
                  color: Color.lerp(palette.mutedInk, palette.accentStrong, t),
                ),
              ),
              const SizedBox(height: 3),
              AnimatedDefaultTextStyle(
                duration: motionDuration(
                  context,
                  const Duration(milliseconds: 200),
                ),
                curve: Curves.easeOutCubic,
                style: TextStyle(
                  color: selected ? palette.accentStrong : palette.mutedInk,
                  fontSize: 10.5,
                  fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
                ),
                child: Text(
                  item.label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
