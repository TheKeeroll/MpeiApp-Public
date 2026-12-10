import React, {useState, useSyncExternalStore} from 'react';
import {Platform, Pressable, StyleSheet, Switch, Text, View} from 'react-native';
import {useTheme} from 'react-native-paper';
import Icon from '@react-native-vector-icons/material-design-icons/static';
import {getMailOfflinePreference} from '../../Mail/OfflineInbox';
import {ExperimentalBadge} from '../../Questionnaires/AutomaticQuestionnairesSwitch';
import {getFavoriteScheduleCache} from '../../Schedule/useScheduleSearchLibrary';
import {withOpacity, type CustomTheme} from '../../Themes/Themes';

export function OfflineCachePanel() {
  const {colors} = useTheme<CustomTheme>();
  const [expanded, setExpanded] = useState(false);
  const store = getFavoriteScheduleCache();
  const {enabled, lowStorage} = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const mail = getMailOfflinePreference();
  const mailCaching = useSyncExternalStore(mail.subscribe, mail.getSnapshot, mail.getSnapshot);
  const switchColors = (checked: boolean) => ({
    trackColor: {true: withOpacity(colors.textUnderline, 58)},
    thumbColor: Platform.OS === 'android' && checked ? colors.textUnderline : undefined,
  });

  return <View style={[styles.panel, {backgroundColor: colors.primary}]}>
    <Pressable style={styles.heading} accessibilityRole="button" accessibilityState={{expanded}}
      onPress={() => {
        if (!expanded) {
          void store.refreshStorage();
          void mail.refreshStorage();
        }
        setExpanded(!expanded);
      }}>
      <Icon name="database-outline" size={24} color={colors.textUnderline}/>
      <Text style={[styles.title, {color: colors.text}]}>Кэширование для офлайн-доступа</Text>
      <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={22} color={colors.textUnderline}/>
    </Pressable>
    {(lowStorage || mailCaching.lowStorage) && <Text accessibilityLiveRegion="polite" style={[styles.warning, {color: colors.warning}]}>
      Накопитель заполнен более чем на 90%. Для офлайн-копий мало места.
    </Text>}
    {expanded && <View style={styles.content}>
      <View style={styles.switchRow}>
        <Text style={[styles.label, {color: colors.text}]}>Данные БАРС и личное расписание</Text>
        <View style={styles.required}>
          <Switch accessibilityLabel="Данные БАРС и личное расписание" value disabled {...switchColors(true)}/>
          <Text style={{color: colors.accent}}>всегда включено</Text>
        </View>
      </View>
      <View style={[styles.switchRow, {borderColor: withOpacity(colors.text, 20)}]}>
        <Text style={[styles.label, {color: colors.text}]}>Избранные расписания</Text>
        <Switch accessibilityLabel="Избранные расписания" value={enabled} onValueChange={store.setEnabled}
          {...switchColors(enabled)}/>
      </View>
      <View style={[styles.switchRow, {borderColor: withOpacity(colors.text, 20)}]}>
        <View style={styles.mailLabel}>
          <ExperimentalBadge/>
          <Text style={[styles.label, {color: colors.text}]}>Почта ОСЭП</Text>
        </View>
        <Switch accessibilityLabel="Почта ОСЭП" value={mailCaching.enabled} onValueChange={mail.setEnabled}
          {...switchColors(mailCaching.enabled)}/>
      </View>
      <Text style={[styles.description, {color: colors.text}]}>
        Без интернета можно прочитать три последних входящих письма, открытых в MpeiApp, и посмотреть их сохранённые вложения размером менее 12 МБ каждое.
        {'\n'}Больше возможностей кэширования ОСЭП - в следующей версии!
      </Text>
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  panel: {marginTop: 10, borderRadius: 10},
  heading: {flexDirection: 'row', alignItems: 'center', padding: 14, gap: 12, minHeight: 48},
  title: {flex: 1, fontSize: 16, fontWeight: '600'},
  warning: {paddingHorizontal: 14, paddingBottom: 10, fontSize: 14},
  content: {paddingHorizontal: 14, paddingBottom: 10, gap: 8},
  switchRow: {flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, borderTopWidth: StyleSheet.hairlineWidth},
  label: {flex: 1, fontSize: 16},
  required: {alignItems: 'center', paddingBottom: 4},
  mailLabel: {flex: 1, gap: 5, paddingTop: 6},
  description: {fontSize: 14, lineHeight: 20},
});
