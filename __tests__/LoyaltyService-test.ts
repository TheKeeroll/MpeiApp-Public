import {Alert} from 'react-native';
import {showCatalogPurchaseAlert} from '../src/Loyalty/LoyaltyAlerts';
import {getLoyaltyCatalogItem} from '../src/Loyalty/LoyaltyCatalog';
import {LoyaltyService, loyaltyService, type LoyaltyPurchaseResult} from '../src/Loyalty/LoyaltyService';

const day = new Date('2026-09-12T12:00:00.000Z');

const createStorage = (initial?: Record<string, unknown>) => {
  const values = new Map<string, string>();
  if (initial) {
    values.set('state', JSON.stringify(initial));
  }
  return {
    getString: (key: string) => values.get(key),
    set: (key: string, value: string) => values.set(key, value),
  };
};

describe('loyalty token economy', () => {
  it('keeps the existing theme entitlement and never charges for the free icons', () => {
    const service = new LoyaltyService(createStorage({balance: 40, lightThemeUnlocked: true}), () => day);

    expect(service.purchase('light-theme').status).toBe('ALREADY_PURCHASED');
    expect(service.purchase('icon-cool').status).toBe('ALREADY_PURCHASED');
    expect(service.purchase('icon-bars').status).toBe('ALREADY_PURCHASED');
    expect(service.getState()).toMatchObject({balance: 40, lightThemeUnlocked: true});
  });

  it('uses free attempts first, then one token, and honours premium access', () => {
    const service = new LoyaltyService(createStorage({
      balance: 2,
      dailyUsageDay: '2026-09-12',
      dailyFeatureUses: {route: 2, qrRegistration: 0, scheduleSearch: 0},
    }), () => day, () => 0.5);

    expect(service.recordSuccessfulFeatureUse('route')).toMatchObject({usedFreeAttempt: true, spentTokens: 0});
    expect(service.recordSuccessfulFeatureUse('route')).toMatchObject({usedFreeAttempt: false, spentTokens: 1});
    expect(service.getState().balance).toBe(1);
    expect(service.recordSuccessfulFeatureUse('route', {premiumAccess: true})).toEqual({
      usedFreeAttempt: false,
      spentTokens: 0,
      usedZeroBalanceFallback: false,
      ignored: true,
    });
    expect(service.getState().balance).toBe(1);
  });

  it('grants the fixed first rewards and enforces the daily rewarded limit', () => {
    const service = new LoyaltyService(createStorage(), () => day, () => 0.99);

    expect(service.grantRewardedReward()).toBe(10);
    expect(service.grantRewardedReward()).toBe(6);
    expect(service.grantRewardedReward()).toBe(5);
    expect(service.grantRewardedReward()).toBe(5);
    expect(service.grantRewardedReward()).toBe(5);
    expect(service.grantRewardedReward()).toBeUndefined();
    expect(service.getState().balance).toBe(31);
  });
});

describe('customization purchase alerts', () => {
  const item = getLoyaltyCatalogItem('light-theme');
  const oneViewHint = 'Всего один просмотр рекламы - и будет хватать!';
  const firstViewHint = 'Первый просмотр rewarded-рекламы в день приносит сразу 10 токенов.';
  const mockBalance = (balance: number, rewardedViewsToday: number) => {
    const base = loyaltyService.getState();
    return jest.spyOn(loyaltyService, 'getState').mockReturnValue({...base, balance, rewardedViewsToday});
  };
  const spyOnAlert = () => jest.spyOn(Alert, 'alert').mockImplementation(() => {});

  afterEach(() => jest.restoreAllMocks());

  it.each([
    [10, 0, oneViewHint],
    [11, 0, firstViewHint],
    [2, 1, firstViewHint],
    [2, 2, oneViewHint],
    [3, 2, firstViewHint],
    [2, 5, firstViewHint],
  ])('offers rewarded ads with the appropriate hint when short by %i after %i views', (shortfall, views, hint) => {
    mockBalance(item.price - shortfall, views);
    const alert = spyOnAlert();
    const onRewarded = jest.fn();
    const purchase = jest.fn();

    showCatalogPurchaseAlert(item, purchase, {adsEnabled: true, onRewarded});

    const [title, message, buttons] = alert.mock.calls[0]!;
    expect(title).toBe('Недостаточно токенов');
    expect(message).toContain(hint);
    const button = buttons?.find(candidate => candidate.text === 'Перейти к rewarded-рекламе');
    expect(button).toBeDefined();
    button?.onPress?.();
    expect(onRewarded).toHaveBeenCalledTimes(1);
    expect(purchase).not.toHaveBeenCalled();
  });

  it('unlocks an affordable item only on confirmation', () => {
    mockBalance(item.price, 0);
    const alert = spyOnAlert();
    const purchase = jest.fn<LoyaltyPurchaseResult, [typeof item.id]>(() => ({status: 'PURCHASED', item}));

    showCatalogPurchaseAlert(item, purchase, {adsEnabled: true, onRewarded: jest.fn()});

    const confirm = alert.mock.calls[0]?.[2]?.find(button => button.text === 'Открыть сейчас');
    expect(confirm).toBeDefined();
    expect(purchase).not.toHaveBeenCalled();
    confirm?.onPress?.();
    expect(purchase).toHaveBeenCalledWith(item.id);
    expect(alert).toHaveBeenLastCalledWith('Готово', `Открыт доступ к предмету «${item.title}».`);
  });

  it('offers the current reward when the balance changes before confirmation', () => {
    const state = mockBalance(item.price, 0);
    const alert = spyOnAlert();
    const purchase = jest.fn<LoyaltyPurchaseResult, [typeof item.id]>(() => ({status: 'INSUFFICIENT_BALANCE', item}));

    showCatalogPurchaseAlert(item, purchase, {adsEnabled: true, onRewarded: jest.fn()});
    state.mockReturnValue({...loyaltyService.getState(), balance: item.price - 2, rewardedViewsToday: 3});
    alert.mock.calls[0]?.[2]?.find(button => button.text === 'Открыть сейчас')?.onPress?.();

    expect(alert.mock.calls[1]?.[1]).toContain(oneViewHint);
  });
});
