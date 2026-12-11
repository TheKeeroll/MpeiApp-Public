import React from 'react';
import {Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle} from 'react-native';
import Icon from '@react-native-vector-icons/material-design-icons/static';
import {useTheme} from 'react-native-paper';
import {mailFileExtension, parseMailCount} from '../../Mail/OwaReader';
import {withOpacity, type CustomTheme} from '../../Themes/Themes';

export type MailIconName = React.ComponentProps<typeof Icon>['name'];

export const mailInputTheme = (colors: CustomTheme['colors']) => ({
  roundness: 12,
  colors: {primary: colors.textUnderline, background: colors.surface, onSurface: colors.text,
    onSurfaceVariant: withOpacity(colors.text, 80), outline: withOpacity(colors.text, 42)},
});

export const MailIcon = ({name, color, size = 22}: {name: MailIconName; color: string; size?: number}) =>
  <Icon name={name} color={color} size={size} accessible={false} importantForAccessibility="no"/>;

type MailCounterProps = {value: string | number; unread: boolean};

export function MailCounter({value, unread}: MailCounterProps) {
  const {colors} = useTheme<CustomTheme>();
  const count = typeof value === 'string' ? parseMailCount(value) : value;
  const color = unread ? count === 0 ? colors.accent : count !== undefined && count <= 4 ? colors.warning : colors.error
    : colors.textUnderline;
  return <Text testID={unread ? 'mail-unread-count' : 'mail-draft-count'}
    style={[styles.counter, {backgroundColor: color, color: accentForeground(color)}]}>{value}</Text>;
}

export function MailButton({label, displayLabel, icon, endIcon, iconOnly, singleLine, quiet, selected, expanded, disabled, counter, style, onPress}: {
  label: string;
  displayLabel?: string;
  icon?: MailIconName;
  endIcon?: MailIconName;
  iconOnly?: boolean;
  singleLine?: boolean;
  quiet?: boolean;
  selected?: boolean;
  expanded?: boolean;
  disabled?: boolean;
  counter?: MailCounterProps;
  style?: StyleProp<ViewStyle>;
  onPress: () => void;
}) {
  const {colors} = useTheme<CustomTheme>();
  const foreground = disabled ? withOpacity(colors.text, 52) : colors.text;
  const secondary = disabled ? foreground : colors.textUnderline;
  return (
    <Pressable accessibilityRole="button"
      accessibilityLabel={counter ? `${label}, ${counter.unread ? 'непрочитанных' : 'писем'}: ${counter.value}` : label}
      accessibilityState={{disabled, selected, expanded}}
      disabled={disabled} onPress={onPress} style={({pressed}) => [styles.button,
        {borderColor: withOpacity(selected ? secondary : colors.text, selected ? 65 : 20),
          backgroundColor: pressed || selected ? withOpacity(secondary, 15) : quiet ? 'transparent' : colors.surface},
        quiet && styles.quiet, iconOnly && styles.iconOnly, style]}>
      {icon && <MailIcon name={icon} color={secondary}/>}
      {!iconOnly && <Text numberOfLines={singleLine ? 1 : undefined} adjustsFontSizeToFit={singleLine} minimumFontScale={0.8}
        style={[styles.label, {color: foreground}, (endIcon || counter) && styles.wideLabel]}>{displayLabel ?? label}</Text>}
      {counter && <MailCounter {...counter}/>}
      {endIcon && <MailIcon name={endIcon} color={secondary} size={19}/>}
    </Pressable>
  );
}

const fileIcons: Record<string, MailIconName> = {
  pdf: 'file-pdf-box', jpg: 'file-jpg-box', jpeg: 'file-jpg-box', png: 'file-png-box',
  txt: 'text-box-outline', doc: 'file-word-box', docx: 'file-word-box', xls: 'file-excel-box',
  xlsx: 'file-excel-box', ppt: 'file-powerpoint-box', pptx: 'file-powerpoint-box', zip: 'folder-zip-outline',
};

export const fileIcon = (name: string): MailIconName => fileIcons[mailFileExtension(name) ?? ''] ?? 'file-document-outline';

export function FileBadge({name}: {name: string}) {
  const {colors} = useTheme<CustomTheme>();
  return (
    <View accessible accessibilityLabel={name} testID={`mail-file-${mailFileExtension(name) ?? 'other'}`}
      style={[styles.file, {backgroundColor: withOpacity(colors.textUnderline, 12)}]}>
      <MailIcon name={name === 'Вложения' ? 'paperclip' : fileIcon(name)} color={colors.textUnderline} size={21}/>
    </View>
  );
}

export function accentForeground(color: string) {
  const match = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(color);
  if (!match) return '#16191E';
  const [red, green, blue] = match.slice(1).map(hex => {
    const channel = parseInt(hex, 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue! > 0.18 ? '#101217' : '#FFFFFF';
}

const styles = StyleSheet.create({
  button: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    minHeight: 46, paddingVertical: 8, paddingHorizontal: 13, borderRadius: 15, borderWidth: 1},
  quiet: {borderWidth: 0},
  iconOnly: {minWidth: 46, paddingHorizontal: 8},
  label: {textAlign: 'center', fontSize: 14, fontWeight: '600', flexShrink: 1},
  wideLabel: {flex: 1, textAlign: 'left'},
  counter: {alignSelf: 'center', minWidth: 24, textAlign: 'center', paddingHorizontal: 7, paddingVertical: 3,
    borderRadius: 9, overflow: 'hidden', fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums']},
  file: {height: 32, minWidth: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center'},
});
