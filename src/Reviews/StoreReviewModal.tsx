import React from 'react';
import {Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {useTheme} from 'react-native-paper';
import {SafeAreaProvider, SafeAreaView} from 'react-native-safe-area-context';
import Icon from '@react-native-vector-icons/material-design-icons/static';
import AnimatedActionButton from '../Screens/CommonComponents/AnimatedActionButton';
import {type CustomTheme, withOpacity} from '../Themes/Themes';

type Props = {
  visible: boolean;
  optedOut: boolean;
  onOptOut: (checked: boolean) => void;
  onShow: () => void;
  onDismiss: () => void;
  onLater: () => void;
  onReview: () => void;
};

export default function StoreReviewModal({visible, optedOut, onOptOut, onShow, onDismiss, onLater, onReview}: Props) {
  const {colors} = useTheme<CustomTheme>();
  const divider = withOpacity(colors.text, 15);
  const muted = withOpacity(colors.text, 65);

  return <Modal visible={visible} transparent animationType="slide" statusBarTranslucent navigationBarTranslucent
    onShow={onShow} onDismiss={onDismiss} onRequestClose={onLater} supportedOrientations={['portrait', 'landscape']}>
    <SafeAreaProvider>
      <SafeAreaView style={styles.overlay}>
        <View accessibilityViewIsModal style={[styles.sheet, {backgroundColor: colors.background, borderColor: divider}]}>
          <View style={[styles.header, {borderBottomColor: divider}]}>
            <View style={[styles.icon, {backgroundColor: withOpacity(colors.textUnderline, 15)}]}>
              <Icon name="star-circle-outline" size={28} color={colors.textUnderline} accessible={false}/>
            </View>
            <Text accessibilityRole="header" style={[styles.title, {color: colors.text}]}>Оцените MpeiApp</Text>
          </View>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
            <Text style={[styles.message, {color: colors.text}]}>
              Оставьте отзыв о MpeiApp или обновите прежний. Ваши замечания помогут улучшить приложение.
            </Text>
            <TouchableOpacity accessibilityRole="checkbox" accessibilityLabel="Больше не показывать"
              accessibilityState={{checked: optedOut}} onPress={() => onOptOut(!optedOut)} style={styles.optOut}>
              <Icon name={optedOut ? 'checkbox-marked' : 'checkbox-blank-outline'} size={21}
                color={muted} accessible={false}/>
              <Text style={{color: muted, fontSize: 14, flexShrink: 1}}>Больше не показывать</Text>
            </TouchableOpacity>
          </ScrollView>
          <View style={[styles.footer, {borderTopColor: divider}]}>
            <TouchableOpacity accessibilityRole="button" onPress={onLater}
              style={[styles.later, {borderColor: withOpacity(colors.text, 35)}]}>
              <Text style={{color: colors.text, fontSize: 16, fontWeight: '600'}}>Позже</Text>
            </TouchableOpacity>
            <AnimatedActionButton title="Оставить отзыв" icon="message-star-outline" visible={visible} onPress={onReview}/>
          </View>
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  </Modal>;
}

const styles = StyleSheet.create({
  overlay: {flex: 1, backgroundColor: '#00000099', alignItems: 'center', justifyContent: 'center', padding: 12},
  sheet: {width: '100%', maxWidth: 560, maxHeight: '96%', borderRadius: 24, borderWidth: 1, overflow: 'hidden'},
  header: {flexDirection: 'row', alignItems: 'center', gap: 12, padding: 18, borderBottomWidth: 1},
  icon: {width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center'},
  title: {flex: 1, fontSize: 23, fontWeight: '700'},
  scroll: {flexGrow: 0, flexShrink: 1},
  content: {paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8},
  message: {fontSize: 16, lineHeight: 24},
  optOut: {minHeight: 44, marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 8},
  footer: {flexDirection: 'row', alignItems: 'center', gap: 10, padding: 16, borderTopWidth: 1},
  later: {flex: 1, minHeight: 52, borderRadius: 16, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center', padding: 8},
});
