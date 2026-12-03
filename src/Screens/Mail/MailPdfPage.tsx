import React from 'react';
import {Image, ScrollView, StyleSheet, Text, View} from 'react-native';
import {useTheme} from 'react-native-paper';
import type {MailPreview} from '../../Mail/MailSession';
import type {CustomTheme} from '../../Themes/Themes';
import {MailButton} from './MailControls';

const magnifications = [1, 1.5, 2, 3];

export default function MailPdfPage({page, onError}: {page: Extract<MailPreview, {kind: 'image'}>; onError: () => void}) {
  const {colors} = useTheme<CustomTheme>();
  const [viewportWidth, setViewportWidth] = React.useState(0);
  const [level, setLevel] = React.useState(0);
  const zoom = magnifications[level]!;
  const width = Math.min(viewportWidth, 820) * zoom;

  return (
    <View style={styles.screen} onLayout={event => setViewportWidth(event.nativeEvent.layout.width)}>
      <ScrollView style={styles.screen} nestedScrollEnabled>
        <ScrollView horizontal nestedScrollEnabled scrollEnabled={width > viewportWidth} contentContainerStyle={styles.center}>
          {width > 0 && <Image source={{uri: page.uri}} resizeMode="contain" onError={onError}
            accessibilityLabel="Страница PDF" style={{width, height: width * page.height / page.width}}/>}
        </ScrollView>
      </ScrollView>
      <View style={styles.controls}>
        <MailButton label="Уменьшить страницу PDF" icon="magnify-minus-outline" iconOnly quiet disabled={level === 0}
          onPress={() => setLevel(current => Math.max(0, current - 1))}/>
        <Text accessibilityLiveRegion="polite" style={{color: colors.text}}>{Math.round(zoom * 100)}%</Text>
        <MailButton label="Увеличить страницу PDF" icon="magnify-plus-outline" iconOnly quiet disabled={level === magnifications.length - 1}
          onPress={() => setLevel(current => Math.min(magnifications.length - 1, current + 1))}/>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1},
  center: {flexGrow: 1, justifyContent: 'center'},
  controls: {flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 10},
});
