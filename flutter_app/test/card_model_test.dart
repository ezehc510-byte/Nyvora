import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:nyvora/core/theme/nyvora_theme.dart';
import 'package:nyvora/core/widgets/nyvora_card_tile.dart';
import 'package:nyvora/models/card_model.dart';

void main() {
  test('NyvoraCardModel formats centeredLabel consistently', () {
    const card = NyvoraCardModel(
      id: 'card-1',
      cardNumber: 1,
      emoji: '💐',
      title: 'Bloom Royale',
      entryPrice: 5.0,
      prizePool: 40.0,
      totalSlots: 8,
      filledSlots: 5,
      status: 'open',
      roundNumber: 12,
    );

    expect(card.centeredLabel, '1 💐');
    expect(card.remainingSlots, 3);
    expect(card.isFull, isFalse);
    expect(card.fillProgress, closeTo(0.625, 0.001));
  });

  testWidgets('NyvoraCardTile renders centered number and emoji and handles tap',
      (tester) async {
    var tapped = false;
    const card = NyvoraCardModel(
      id: 'card-2',
      cardNumber: 2,
      emoji: '☠️',
      title: 'Skull Vault',
      entryPrice: 10.0,
      prizePool: 80.0,
      totalSlots: 8,
      filledSlots: 4,
      status: 'open',
      roundNumber: 4,
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: NyvoraTheme.darkTheme,
        home: Scaffold(
          body: SizedBox(
            width: 200,
            height: 260,
            child: NyvoraCardTile(
              card: card,
              onTap: () => tapped = true,
            ),
          ),
        ),
      ),
    );

    expect(find.text('2 ☠️'), findsOneWidget);
    await tester.tap(find.byType(NyvoraCardTile));
    expect(tapped, isTrue);
  });
}
