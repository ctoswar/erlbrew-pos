import 'package:flutter/material.dart';

import '../theme/app_theme.dart';

class MissionIconChoice {
  const MissionIconChoice({
    required this.key,
    required this.label,
    required this.icon,
  });

  final String key;
  final String label;
  final IconData icon;
}

const missionIconChoices = <MissionIconChoice>[
  MissionIconChoice(
    key: 'auto',
    label: 'Auto (from name)',
    icon: Icons.auto_awesome,
  ),
  MissionIconChoice(key: 'coffee', label: 'Coffee', icon: Icons.local_cafe),
  MissionIconChoice(
    key: 'matcha',
    label: 'Matcha',
    icon: Icons.emoji_food_beverage,
  ),
  MissionIconChoice(
    key: 'coldbrew',
    label: 'Cold Brew',
    icon: Icons.local_drink,
  ),
  MissionIconChoice(key: 'pastry', label: 'Pastry', icon: Icons.bakery_dining),
  MissionIconChoice(key: 'target', label: 'Target', icon: Icons.track_changes),
  MissionIconChoice(key: 'star', label: 'Star', icon: Icons.star_rounded),
  MissionIconChoice(
    key: 'flame',
    label: 'Flame / Streak',
    icon: Icons.local_fire_department,
  ),
  MissionIconChoice(
    key: 'gift',
    label: 'Gift',
    icon: Icons.card_giftcard,
  ),
  MissionIconChoice(
    key: 'calendar',
    label: 'Calendar',
    icon: Icons.calendar_month,
  ),
  MissionIconChoice(key: 'trophy', label: 'Trophy', icon: Icons.emoji_events),
  MissionIconChoice(
    key: 'iced_coffee',
    label: 'Iced coffee',
    icon: Icons.local_drink,
  ),
  MissionIconChoice(
    key: 'bakery',
    label: 'Bakery',
    icon: Icons.bakery_dining,
  ),
];

final Map<String, IconData> missionIconMap = Map.unmodifiable({
  for (final choice in missionIconChoices) choice.key: choice.icon,
});

MissionIconChoice missionIconChoiceFromKey(String? key) {
  final normalized = (key ?? 'auto').trim().toLowerCase();
  return missionIconChoices.firstWhere(
    (choice) => choice.key == normalized,
    orElse: () => missionIconChoices.first,
  );
}

String inferredMissionIconKey(String? name) {
  final text = (name ?? '').toLowerCase();
  if (text.contains('matcha')) return 'matcha';
  if (text.contains('cold brew') ||
      text.contains('coldbrew') ||
      text.contains('iced')) {
    return 'coldbrew';
  }
  if (text.contains('bakery') ||
      text.contains('pastry') ||
      text.contains('croissant') ||
      text.contains('bread') ||
      text.contains('cake')) {
    return 'bakery';
  }
  if (text.contains('streak') || text.contains('consecutive')) return 'flame';
  if (text.contains('target') || text.contains('challenge')) return 'target';
  if (text.contains('star')) return 'star';
  if (text.contains('gift') || text.contains('reward')) return 'gift';
  if (text.contains('weekly') ||
      text.contains('daily') ||
      text.contains('calendar')) {
    return 'calendar';
  }
  if (text.contains('trophy') || text.contains('champion')) return 'trophy';
  if (text.contains('coffee') || text.contains('espresso')) return 'coffee';
  return 'target';
}

IconData missionIconData({
  String? iconKey,
  String? title,
}) {
  final selectedKey = (iconKey == null || iconKey.trim().isEmpty)
      ? 'auto'
      : iconKey.trim().toLowerCase();
  final key =
      selectedKey == 'auto' ? inferredMissionIconKey(title) : selectedKey;
  return missionIconMap[key] ?? missionIconMap['target']!;
}

class MissionIcon extends StatelessWidget {
  const MissionIcon({
    super.key,
    this.iconKey,
    this.title,
    this.size = 46,
    this.iconSize = 23,
  });

  final String? iconKey;
  final String? title;
  final double size;
  final double iconSize;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: palette.accent.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(14),
      ),
      alignment: Alignment.center,
      child: Icon(
        missionIconData(iconKey: iconKey, title: title),
        size: iconSize,
        color: palette.accentStrong,
      ),
    );
  }
}
