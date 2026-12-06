import {Alert} from 'react-native';
import type {LoyaltyCatalogItem, LoyaltyItemId} from './LoyaltyCatalog';
import {DAILY_REWARDED_REWARDS, loyaltyService, type LoyaltyPurchaseResult, type LoyaltyState} from './LoyaltyService';

const tokenWord = (amount: number): string => {
  const lastTwoDigits = amount % 100;
  const lastDigit = amount % 10;
  if (lastTwoDigits >= 11 && lastTwoDigits <= 14) {
    return 'токенов';
  }
  if (lastDigit === 1) {
    return 'токен';
  }
  if (lastDigit >= 2 && lastDigit <= 4) {
    return 'токена';
  }
  return 'токенов';
};

export const showInsufficientTokensAlert = (
  subject: string,
  requiredTokens: number,
  prefix?: string,
): void => {
  Alert.alert(
    'Недостаточно токенов',
    `${prefix ? `${prefix} ` : ''}Для «${subject}» нужно ${requiredTokens} ${tokenWord(requiredTokens)}. Посмотрите рекламу в разделе «Лояльность», чтобы пополнить баланс.`,
  );
};

export function showCatalogPurchaseAlert(
  item: LoyaltyCatalogItem,
  purchase: (id: LoyaltyItemId) => LoyaltyPurchaseResult | {status: 'PREMIUM_ACCESS'; item: LoyaltyCatalogItem},
  {adsEnabled, onRewarded}: {adsEnabled: boolean; onRewarded: () => void},
) {
  const customization = item.kind !== 'ads-removal';
  const price = `${item.price} ${tokenWord(item.price)}`;
  const showInsufficient = ({balance, rewardedViewsToday}: LoyaltyState) => {
    if (!customization) {
      showInsufficientTokensAlert(item.title, item.price);
      return;
    }

    const next = DAILY_REWARDED_REWARDS[rewardedViewsToday];
    const oneViewEnough = adsEnabled && next
      && (rewardedViewsToday === 0 || next.min < next.max)
      && item.price - balance <= next.min;
    const hint = oneViewEnough
      ? 'Всего один просмотр рекламы - и будет хватать!'
      : 'Первый просмотр rewarded-рекламы в день приносит сразу 10 токенов.';
    Alert.alert('Недостаточно токенов', `Для «${item.title}» нужно ${price}. ${hint}`, [
      {text: 'Отмена', style: 'cancel'},
      {text: 'Перейти к rewarded-рекламе', onPress: onRewarded},
    ]);
  };

  const state = loyaltyService.getState();
  if (state.balance < item.price) {
    showInsufficient(state);
    return;
  }

  Alert.alert('Подтвердите покупку', `Открыть «${item.title}» за ${price}?`, [
    {text: 'Отмена', style: 'cancel'},
    {
      text: customization ? 'Открыть сейчас' : 'Купить',
      onPress: () => {
        const result = purchase(item.id);
        if (result.status === 'INSUFFICIENT_BALANCE') showInsufficient(loyaltyService.getState());
        if (result.status === 'PURCHASED') Alert.alert('Готово', `Открыт доступ к предмету «${item.title}».`);
      },
    },
  ]);
}
