import React from 'react';
import {Image, Platform, Pressable, StyleSheet, Switch, Text, View} from 'react-native';
import {useTheme} from 'react-native-paper';
import Icon from '@react-native-vector-icons/material-design-icons/static';
import {getSeasonalLoyaltyCatalogItem, type LoyaltyCatalogItem} from '../../Loyalty/LoyaltyCatalog';
import {SEASONAL_MEMORY_NOTICE} from '../../Seasonal/SeasonalDevice';
import {SEASONAL_EFFECTS, type SeasonalEffectId} from '../../Seasonal/SeasonalEffectsCatalog';
import {useSeasonalEffects} from '../../Seasonal/SeasonalEffectsPreferences';
import {seasonalProfiles, snowColor} from '../../Seasonal/SeasonalSprites';
import {withOpacity, type CustomTheme} from '../../Themes/Themes';

export function SeasonalEffectPreview({id, size = 25}: {id: SeasonalEffectId; size?: number}) {
  const {dark} = useTheme<CustomTheme>();
  const {preview} = seasonalProfiles[id];
  return <Image source={preview.image} accessible={false} resizeMode="contain"
    style={{width: size, height: size, tintColor: preview.snow ? snowColor(dark) : undefined}}/>;
}

export function SeasonalEffectsPanel({onLockedPress}: {onLockedPress: (item: LoyaltyCatalogItem) => void}) {
  const {colors} = useTheme<CustomTheme>();
  const {available, preferences, selected, canUse, select, setAutomatic} = useSeasonalEffects();
  const [expanded, setExpanded] = React.useState(false);
  const active = SEASONAL_EFFECTS.find(effect => effect.id === selected);
  const heading = <>
    <Icon name="weather-snowy" size={25} color={colors.textUnderline}/>
    <View style={styles.grow}>
      <Text style={[styles.label, {color: colors.text}]}>Сезонные и праздничные анимации</Text>
      <Text style={{color: available ? colors.text : colors.warning}}>
        {available
          ? `${preferences.automatic ? 'Автоматически · ' : ''}${active?.title ?? 'Без анимации'}`
          : SEASONAL_MEMORY_NOTICE}
      </Text>
    </View>
  </>;

  return <View style={[styles.panel, {backgroundColor: colors.primary}]}>
    {available
      ? <Pressable style={styles.heading} accessibilityRole="button" accessibilityState={{expanded}}
          onPress={() => setExpanded(value => !value)}>
          {heading}
          <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={22} color={colors.textUnderline}/>
        </Pressable>
      : <View style={styles.heading}>{heading}</View>}
    {available && expanded && <View style={styles.controls}>
      <View style={[styles.autoRow, {borderColor: withOpacity(colors.text, 20)}]}>
        <View style={styles.grow}>
          <Text style={[styles.label, {color: colors.text}]}>Выбирать сезоны и праздники автоматически</Text>
          <Text style={[styles.description, {color: colors.text}]}>
            Анимация сезона или разблокированного праздника выбирается по московской дате.
          </Text>
        </View>
        <Switch accessibilityLabel="Выбирать сезоны и праздники автоматически" value={preferences.automatic}
          onValueChange={setAutomatic} trackColor={{true: withOpacity(colors.textUnderline, 58)}}
          thumbColor={Platform.OS === 'android' && preferences.automatic ? colors.textUnderline : undefined}/>
      </View>
      <Pressable accessibilityRole="button" accessibilityState={{selected: !selected && !preferences.automatic}}
        onPress={() => select('off')} style={[styles.choice, {backgroundColor: colors.surface}]}>
        <View style={styles.preview}><Icon name="minus-circle-outline" size={24} color={colors.textUnderline}/></View>
        <Text style={[styles.choiceTitle, {color: colors.text}]}>Без анимации</Text>
        {!selected && !preferences.automatic && <Icon name="check" size={20} color={colors.textUnderline}/>}
      </Pressable>
      {(['season', 'holiday'] as const).map(kind => <React.Fragment key={kind}>
        <Text style={[styles.label, {color: colors.text}]}>{kind === 'season' ? 'Сезоны' : 'Праздники'}</Text>
        {SEASONAL_EFFECTS.filter(effect => effect.kind === kind).map(effect => {
          const owned = canUse(effect.id);
          const chosen = selected === effect.id;
          const item = getSeasonalLoyaltyCatalogItem(effect.id);
          return <Pressable key={effect.id} accessibilityRole="button" accessibilityState={{selected: chosen}}
            onPress={() => owned ? select(effect.id) : onLockedPress(item)}
            style={[styles.choice, {backgroundColor: colors.surface}]}>
            <View style={styles.preview}><SeasonalEffectPreview id={effect.id}/></View>
            <View style={styles.grow}>
              <Text style={[styles.label, {color: colors.text}]}>{effect.title}</Text>
              <Text style={[styles.description, {color: colors.text}]}>{effect.description}</Text>
            </View>
            {chosen && <Icon name="check" size={20} color={colors.textUnderline}/>}
            {!owned && <View style={styles.price}>
              <Icon name="lock-outline" size={17} color={colors.textUnderline}/>
              <Text style={{color: colors.textUnderline}}>{item.price} токенов</Text>
            </View>}
          </Pressable>;
        })}
      </React.Fragment>)}
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  panel: {marginTop: 10, borderRadius: 10},
  heading: {flexDirection: 'row', alignItems: 'center', padding: 14, gap: 12},
  grow: {flex: 1},
  label: {fontSize: 16, fontWeight: '600'},
  description: {fontSize: 13, marginTop: 3},
  controls: {paddingHorizontal: 14, paddingBottom: 14, gap: 8},
  autoRow: {flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 12, marginBottom: 3, borderBottomWidth: StyleSheet.hairlineWidth},
  choice: {minHeight: 49, borderRadius: 9, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 6, gap: 8},
  preview: {width: 32, alignItems: 'center'},
  choiceTitle: {flex: 1, fontSize: 16},
  price: {alignItems: 'center', gap: 2},
});
