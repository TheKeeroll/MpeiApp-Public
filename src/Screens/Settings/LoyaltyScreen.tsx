import React from 'react';
import {Image, type ImageSourcePropType, type LayoutChangeEvent, Platform, ScrollView, Text, TouchableOpacity, View} from 'react-native';
import {useTheme} from 'react-native-paper';
import MaterialIcons from "@react-native-vector-icons/material-icons/static";
import {NavigationHeader} from '../CommonComponents/DrawerHeader';
import {useAds} from '../../Ads/AdsProvider';
import {useRewardedAd} from '../../Ads/useRewardedAd';
import {getLoyaltyCatalogItem, LOYALTY_CATALOG, type LoyaltyCatalogItem} from '../../Loyalty/LoyaltyCatalog';
import {showCatalogPurchaseAlert} from '../../Loyalty/LoyaltyAlerts';
import {useLoyalty} from '../../Loyalty/LoyaltyProvider';
import {DAILY_REWARDED_REWARDS} from '../../Loyalty/LoyaltyService';
import {withOpacity, type CustomTheme} from '../../Themes/Themes';
import type {QRFrameName} from '../../API/BARS';
import {AppearanceChoice, AppearanceControls, appearanceSummary} from './AppearanceControls';
import {hasThemedIcon, iconPreviews} from './IconAppearance';
import {SeasonalEffectPreview} from './SeasonalEffectsPanel';
import {useSeasonalEffects} from '../../Seasonal/SeasonalEffectsPreferences';
import {SEASONAL_EFFECTS} from '../../Seasonal/SeasonalEffectsCatalog';
import {SEASONAL_MEMORY_NOTICE} from '../../Seasonal/SeasonalDevice';
import {SeasonalExclusion} from '../../Seasonal/SeasonalExclusion';

const qrFramePreviewSources: Record<Exclude<QRFrameName, 'qr-frame'>, ImageSourcePropType> = {
  empty: require('../../../assets/images/QRScan/qr-no_frame_text.webp'),
  'qr-frame-black': require('../../../assets/images/QRScan/qr-frame-black.webp'),
  'qr-frame-green': require('../../../assets/images/QRScan/qr-frame-green.webp'),
  'qr-frame-red': require('../../../assets/images/QRScan/qr-frame-red.webp'),
};

const CatalogPreview: React.FC<{item: LoyaltyCatalogItem, owned: boolean}> = ({item, owned}) => {
  const {colors} = useTheme<CustomTheme>();

  if (item.kind === 'icon' && item.iconName) {
    return <Image source={iconPreviews[item.iconName]} style={{height: 46, width: 46, borderRadius: 10, opacity: owned ? .75 : 1}}/>;
  }

  if (item.kind === 'qr-frame' && item.frameName) {
    return <Image source={qrFramePreviewSources[item.frameName]} resizeMode="contain" style={{height: 50, width: 50, opacity: owned ? .75 : 1}}/>;
  }

  if (item.seasonalEffectId) return <SeasonalEffectPreview id={item.seasonalEffectId} size={38}/>;

  return <MaterialIcons name="light-mode" size={29} color={owned ? colors.accent : colors.textUnderline}/>;
};

const customizationCatalog = LOYALTY_CATALOG.filter(item => item.kind !== 'ads-removal'
  && (Platform.OS === 'android' || item.iconName !== 'cool'));
const categories = [
  {id: 'all', title: 'Все'}, {id: 'theme', title: 'Темы'}, {id: 'icon', title: 'Иконки'}, {id: 'qr-frame', title: 'QR-рамки'},
  {id: 'seasonal-effect', title: 'Анимации'},
] as const;
const adsRemovalItem = getLoyaltyCatalogItem('ads-removal');

const LoyaltyScreen: React.FC<{navigation: any, route: any}> = props => {
  const {colors} = useTheme<CustomTheme>();
  const {navigation} = props;
  const [category, setCategory] = React.useState<typeof categories[number]['id']>('all');
  const [themeExpanded, setThemeExpanded] = React.useState(false);
  const scrollRef = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [rewardedY, setRewardedY] = React.useState<number>();
  const {adsEnabled} = useAds();
  const {available: seasonalAvailable} = useSeasonalEffects();
  const {
    adsRemovalUnlocked,
    displayedBalance,
    effectiveContentAccess,
    grantRewardedReward,
    isCatalogItemOwned,
    purchase,
    state,
  } = useLoyalty();
  const dailyRewardedLimit = DAILY_REWARDED_REWARDS.length;
  const rewardedLeft = Math.max(0, dailyRewardedLimit - state.rewardedViewsToday);
  const rewarded = useRewardedAd(rewardedLeft, grantRewardedReward);
  const nextReward = DAILY_REWARDED_REWARDS[state.rewardedViewsToday];
  const nextRewardText = nextReward && (nextReward.min === nextReward.max
    ? `${nextReward.min} токенов` : `${nextReward.min}–${nextReward.max} токенов`);
  const adsRemovalOwned = isCatalogItemOwned(adsRemovalItem);
  const adsRemovalStatusText = adsRemovalOwned
    ? effectiveContentAccess ? 'Временно отключено с DragoNet' : 'Отключено навсегда'
    : `${adsRemovalItem.price} токенов`;
  const rewardedRequested = props.route?.params?.scrollToRewarded === true;
  const scrollToRewarded = React.useCallback(() => {
    scrollRef.current?.scrollTo({y: Math.max(0, (rewardedY ?? 0) - 12), animated: true});
  }, [rewardedY]);

  React.useEffect(() => {
    if (!rewardedRequested || rewardedY === undefined || !scrollRef.current) return;
    scrollToRewarded();
    navigation.setParams({scrollToRewarded: undefined});
  }, [navigation, rewardedRequested, rewardedY, scrollToRewarded]);

  const onRewardedLayout = (event: LayoutChangeEvent) => {
    setRewardedY(event.nativeEvent.layout.y);
    rewarded.refresh();
  };

  const purchaseItem = (item: LoyaltyCatalogItem) => {
    if (!isCatalogItemOwned(item)) {
      showCatalogPurchaseAlert(item, purchase, {adsEnabled, onRewarded: scrollToRewarded});
    }
  };

  const rewardedButtonTitle = !adsEnabled
    ? 'Реклама недоступна'
    : rewardedLeft === 0
      ? 'Лимит рекламы на сегодня исчерпан'
      : rewarded.state === 'LOADING'
        ? 'Загружаем рекламу…'
        : rewarded.state === 'SHOWING' || rewarded.state === 'REWARDED'
          ? 'Просмотр рекламы…'
          : rewarded.state === 'FAILED'
            ? 'Попробовать снова'
            : 'Посмотреть рекламу';

  return (
    <View style={{flex: 1, backgroundColor: colors.background}}>
      <NavigationHeader backable {...props} title="Лояльность"/>
      <View ref={rewarded.viewportRef} collapsable={false} onLayout={rewarded.refresh} style={{flex: 1}}>
      <ScrollView ref={scrollRef} {...rewarded.scrollProps} contentContainerStyle={{width: '90%', alignSelf: 'center', paddingBottom: 28}}>
        <View style={{marginTop: 18, padding: 16, borderRadius: 12, backgroundColor: colors.primary}}>
          <View style={{flexDirection: 'row', alignItems: 'center', justifyContent: 'center'}}>
            <MaterialIcons name="loyalty" size={28} color={colors.textUnderline}/>
            <Text style={{marginLeft: 8, fontSize: 26, fontWeight: 'bold', color: colors.text}}>{displayedBalance}</Text>
          </View>
          <Text style={{marginTop: 5, textAlign: 'center', color: withOpacity(colors.text, 75)}}>токенов лояльности</Text>
          {effectiveContentAccess && (
            <Text style={{marginTop: 7, textAlign: 'center', color: colors.textUnderline}}>DragoNet временно открывает все преимущества</Text>
          )}
        </View>

        {adsEnabled ? (
          <SeasonalExclusion ref={rewarded.slotRef} onLayout={onRewardedLayout}
            style={{marginTop: 16, borderRadius: 12, backgroundColor: colors.surface}}>
            <TouchableOpacity disabled={rewarded.disabled} onPress={() => void rewarded.show()} activeOpacity={.85}
              accessibilityRole="button" accessibilityLabel="Посмотреть рекламу за токены" style={{padding: 14}}>
              <Text style={{fontSize: 18, fontWeight: 'bold', color: colors.text}}>Награда за рекламу</Text>
              <Text style={{marginTop: 4, color: withOpacity(colors.text, 80)}}>
                Просмотров сегодня: {state.rewardedViewsToday}/{dailyRewardedLimit} · осталось {rewardedLeft}{nextRewardText ? ` · следующая награда ${nextRewardText}` : ''}
              </Text>
              <TouchableOpacity
                disabled={rewarded.disabled}
                onPress={() => void rewarded.show()}
                style={{
                  marginTop: 12,
                  minHeight: 48,
                  borderRadius: 10,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: colors.primary,
                  opacity: rewarded.disabled ? 0.5 : 1,
                }}
              >
                <Text style={{fontWeight: 'bold', color: colors.textUnderline}}>{rewardedButtonTitle}</Text>
              </TouchableOpacity>
            </TouchableOpacity>
          </SeasonalExclusion>
        ) : (
          <View onLayout={onRewardedLayout} style={{marginTop: 16, padding: 14, borderRadius: 12, backgroundColor: colors.surface}}>
            <Text style={{fontSize: 18, fontWeight: 'bold', color: colors.text}}>Реклама отключена</Text>
            <Text style={{marginTop: 4, color: withOpacity(colors.text, 80)}}>
              {effectiveContentAccess
                ? 'DragoNet временно отключает рекламу и доступ к rewarded-наградам.'
                : adsRemovalUnlocked
                  ? 'Постоянное отключение рекламы куплено для этого устройства.'
                  : 'Реклама временно недоступна.'}
            </Text>
          </View>
        )}

        <TouchableOpacity
          disabled={adsRemovalOwned}
          onPress={() => purchaseItem(adsRemovalItem)}
          style={{
            marginTop: 24,
            padding: 16,
            minHeight: 106,
            borderRadius: 14,
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: colors.primary,
            borderWidth: 1,
            borderColor: adsRemovalOwned ? withOpacity(colors.accent, 55) : withOpacity(colors.textUnderline, 55),
            opacity: adsRemovalOwned ? .78 : 1,
          }}
        >
          <View style={{height: 54, width: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: withOpacity(colors.backdrop, 45)}}>
            <MaterialIcons name="block" size={31} color={adsRemovalOwned ? colors.accent : colors.textUnderline}/>
          </View>
          <View style={{marginLeft: 13, flex: 1}}>
            <Text style={{fontSize: 18, fontWeight: 'bold', color: colors.text}}>Без рекламы навсегда</Text>
            <Text style={{marginTop: 3, color: withOpacity(colors.text, 78)}}>Убирает баннеры и rewarded-рекламу на этом устройстве.</Text>
            <Text style={{marginTop: 6, fontWeight: 'bold', color: adsRemovalOwned ? colors.accent : colors.textUnderline}}>{adsRemovalStatusText}</Text>
          </View>
          {!adsRemovalOwned && <MaterialIcons name="lock" size={22} color={withOpacity(colors.text, 70)}/>}
        </TouchableOpacity>

        <Text style={{marginTop: 24, marginBottom: 4, color: colors.text, fontSize: 18, fontWeight: 'bold'}}>Предметы кастомизации</Text>
        <View style={{flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8}}>
          {categories.map(({id, title}) => <AppearanceChoice key={id} title={title} selected={category === id}
            onPress={() => setCategory(id)}/>)}
        </View>
        {category === 'seasonal-effect' && !seasonalAvailable && <Text style={{color: colors.warning, marginTop: 12}}>{SEASONAL_MEMORY_NOTICE}</Text>}
        {customizationCatalog.filter(item => (category === 'all' || item.kind === category)
          && (seasonalAvailable || item.kind !== 'seasonal-effect')).map(item => {
          const owned = isCatalogItemOwned(item);
          const effect = SEASONAL_EFFECTS.find(candidate => candidate.id === item.seasonalEffectId);
          const manageTheme = owned && item.kind === 'theme';
          const statusText = item.price === 0 ? 'Бесплатно' : owned
            ? effectiveContentAccess ? 'Доступно с DragoNet' : 'Куплено'
            : `${item.price} токенов`;

          return (
            <View key={item.id}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{expanded: manageTheme ? themeExpanded : undefined}}
                disabled={owned && !manageTheme}
                onPress={manageTheme ? () => setThemeExpanded(value => !value) : () => purchaseItem(item)}
                style={{
                  marginTop: 10,
                  padding: 13,
                  minHeight: 62,
                  borderRadius: 10,
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: colors.primary,
                  opacity: owned && !manageTheme ? 0.85 : 1,
                }}
              >
                <CatalogPreview item={item} owned={owned}/>
                <View style={{marginLeft: 12, flex: 1}}>
                  <Text style={{fontSize: 16, fontWeight: 'bold', color: colors.text}}>{item.title}</Text>
                  {item.kind === 'theme' && <Text style={{marginTop: 3, color: colors.text}}>{appearanceSummary}</Text>}
                  {effect && <Text style={{marginTop: 3, color: colors.text}}>{effect.description}</Text>}
                  {item.iconName && hasThemedIcon(item.iconName) && <Text style={{color: colors.textUnderline}}>тематич.</Text>}
                  <Text style={{marginTop: 2, color: owned ? colors.text : colors.textUnderline}}>{statusText}</Text>
                </View>
                {!owned && <MaterialIcons name="lock" size={22} color={withOpacity(colors.text, 70)}/>}
                {manageTheme && <MaterialIcons name={themeExpanded ? 'expand-less' : 'expand-more'} size={22} color={colors.textUnderline}/>}
              </TouchableOpacity>
              {manageTheme && themeExpanded && <AppearanceControls/>}
            </View>
          );
        })}
      </ScrollView>
      </View>
    </View>
  );
};

export default LoyaltyScreen;
