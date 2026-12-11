import React from 'react';
import {StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import Icon from '@react-native-vector-icons/fontawesome/static';
import MtIcons from '@react-native-vector-icons/material-icons/static';
import {useTheme} from 'react-native-paper';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useTokenBalanceBadgeInset} from '../../Loyalty/TokenBalanceBadge';
import type {CustomTheme} from '../../Themes/Themes';

const ScreenHeader: React.FC<{
    title: string;
    menu?: boolean;
    onPress?: () => void;
}> = ({title, menu, onPress}) => {
    const {colors} = useTheme<CustomTheme>();
    const insets = useSafeAreaInsets();
    const sideInset = useTokenBalanceBadgeInset() + Math.max(insets.left, insets.right);

    return (
        <View style={[styles.header, {paddingTop: insets.top, minHeight: insets.top + 56,
            paddingHorizontal: sideInset, backgroundColor: colors.backdrop}]}>
            {onPress && (
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={menu ? 'Открыть меню' : 'Назад'}
                    onPress={onPress} style={[styles.action, {left: insets.left + 4, top: insets.top}]}>
                    {menu ? <Icon name="bars" size={25} color={colors.text}/> :
                        <MtIcons name="navigate-before" size={40} color={colors.text}/>}
                </TouchableOpacity>
            )}
            <Text accessibilityRole="header" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}
                style={[styles.title, {color: colors.text}]}>{title}</Text>
        </View>
    );
};

const DrawerHeader: React.FC<{navigation: any; title: string}> = ({navigation, title}) =>
    <ScreenHeader title={title} menu onPress={navigation.openDrawer}/>;

export const NavigationHeader: React.FC<{navigation: any; title: string; beforeGoBack?: () => void; backable?: boolean}> =
    ({navigation, title, beforeGoBack, backable}) => (
        <ScreenHeader title={title} onPress={backable ? beforeGoBack ?? (() => navigation.goBack()) : undefined}/>
    );

const styles = StyleSheet.create({
    header: {width: '100%', justifyContent: 'center', shadowOpacity: 0.4, shadowColor: '#00000040',
        shadowOffset: {height: 4, width: 0}, zIndex: 10},
    action: {position: 'absolute', bottom: 0, width: 44, alignItems: 'center', justifyContent: 'center', zIndex: 1},
    title: {paddingVertical: 5, fontSize: 20, fontWeight: '600', textAlign: 'center'},
});

export default DrawerHeader;
