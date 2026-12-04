import React from 'react';
import {Platform, Pressable, StyleSheet, Switch, Text, View} from 'react-native';
import {useTheme} from 'react-native-paper';
import Icon from '@react-native-vector-icons/material-design-icons/static';
import {supportsSystemColors, themeColors, themeModes, useAppAppearance} from '../../Themes/Appearance';
import {type CustomTheme, withOpacity} from '../../Themes/Themes';

export const appearanceSummary = Platform.OS === 'android'
  ? 'Светлая, тёмная и системная тема, цвет интерфейса и AMOLED'
  : 'Светлая, тёмная и системная тема';

export function AppearanceChoice({title, selected, onPress, sample}: {
  title: string; selected: boolean; onPress: () => void; sample?: string;
}) {
  const {colors} = useTheme<CustomTheme>();
  return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{selected}} onPress={onPress}
    style={[styles.choice, {backgroundColor: colors.primary, borderColor: selected ? colors.textUnderline : withOpacity(colors.text, 25)}]}>
    {sample && <View style={[styles.swatch, {backgroundColor: sample}]}/>}
    <Text style={{color: colors.text, flexShrink: 1}}>{title}</Text>
    {selected && <Icon name="check" size={17} color={colors.textUnderline}/>}
  </Pressable>;
}

export function AppearanceControls() {
  const {colors, dark} = useTheme<CustomTheme>();
  const {preferences, update} = useAppAppearance();
  return <View style={styles.controls}>
    <Text style={[styles.label, {color: colors.text}]}>Яркость темы</Text>
    <View style={styles.choices}>
      {themeModes.map(({id, title}) => <AppearanceChoice key={id} title={title} selected={preferences.mode === id}
        onPress={() => update({mode: id})}/>)}
    </View>
    {Platform.OS === 'android' && <>
      <View style={styles.switchRow}>
        <View style={{flex: 1}}>
          <Text style={[styles.label, {color: colors.text}]}>AMOLED</Text>
          <Text style={{color: colors.text}}>Чёрный фон в тёмной теме</Text>
        </View>
        <Switch accessibilityLabel="AMOLED" value={preferences.amoled} onValueChange={amoled => update({amoled})}
          trackColor={{true: colors.textUnderline}}/>
      </View>
      <Text style={[styles.label, {color: colors.text}]}>Цвет интерфейса</Text>
      <View style={styles.choices}>
        <AppearanceChoice title="По умолчанию" selected={preferences.palette === 'default'} onPress={() => update({palette: 'default'})}/>
        {supportsSystemColors && <AppearanceChoice title="Цвета системы" selected={preferences.palette === 'system'}
          onPress={() => update({palette: 'system'})}/>}
        {themeColors.map(color => <AppearanceChoice key={color.id} title={color.title} sample={dark ? color.dark : color.light}
          selected={preferences.palette === color.id} onPress={() => update({palette: color.id})}/>)}
      </View>
    </>}
  </View>;
}

export function AppearancePanel({unlocked, onLockedPress}: {unlocked: boolean; onLockedPress: () => void}) {
  const {colors} = useTheme<CustomTheme>();
  const [expanded, setExpanded] = React.useState(false);
  return <View style={[styles.panel, {backgroundColor: colors.primary}]}>
    <Pressable accessibilityRole="button" accessibilityState={{expanded: unlocked && expanded}}
      onPress={unlocked ? () => setExpanded(value => !value) : onLockedPress} style={styles.heading}>
      <Icon name="theme-light-dark" size={25} color={colors.textUnderline}/>
      <View style={{flex: 1}}>
        <Text style={[styles.label, {color: colors.text}]}>Темы оформления</Text>
        <Text style={{color: colors.text}}>{appearanceSummary}</Text>
      </View>
      <Icon name={unlocked ? (expanded ? 'chevron-up' : 'chevron-down') : 'lock'} size={22} color={colors.textUnderline}/>
    </Pressable>
    {unlocked && expanded && <AppearanceControls/>}
  </View>;
}

const styles = StyleSheet.create({
  panel: {marginTop: 10, borderRadius: 10},
  heading: {flexDirection: 'row', alignItems: 'center', padding: 14, gap: 12},
  controls: {padding: 14, gap: 10},
  label: {fontSize: 16, fontWeight: '600'},
  choices: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  choice: {minHeight: 44, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: 1,
    flexDirection: 'row', alignItems: 'center', gap: 6},
  switchRow: {flexDirection: 'row', alignItems: 'center', gap: 10},
  swatch: {width: 14, height: 14, borderRadius: 7},
});
