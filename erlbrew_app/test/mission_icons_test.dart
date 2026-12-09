import 'package:erlbrew_app/utils/mission_icons.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('auto mission icons infer iced coffee as cold brew', () {
    expect(
      missionIconData(iconKey: 'auto', title: 'Order 3 iced coffee drinks'),
      missionIconMap['coldbrew'],
    );
  });

  test('legacy missions and unknown keys fall back safely', () {
    expect(
      missionIconData(title: 'Complete 3 orders'),
      missionIconMap['target'],
    );
    expect(
      missionIconData(iconKey: 'not-a-mission-icon', title: 'Special'),
      missionIconMap['target'],
    );
  });
}
