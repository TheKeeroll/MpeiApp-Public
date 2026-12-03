import React from "react";
import {createBottomTabNavigator} from "@react-navigation/bottom-tabs";
import {View, Text, Platform, useWindowDimensions} from "react-native";
import FIcon from "@react-native-vector-icons/feather/static"
import MCIcon from "@react-native-vector-icons/material-design-icons/static"
import MtIcon from "@react-native-vector-icons/material-icons/static"
import MapScreen from './Map/MapScreen'
import BARSDrawer from "./BARS/BARSDrawer";
import ScheduleStack from "./Schedule/ScheduleStack";
import {useTheme} from "react-native-paper";
import {CustomTheme} from "../Themes/Themes";
import SettingsStack from "./Settings/SettingsStack";
import QRCodeScanner from "./QR-Scanner/QRCodeScanner";
import MailScreen from './Mail/MailScreen';

const Stack = createBottomTabNavigator()


const Navigator:React.FC = () => {
    const {colors} = useTheme<CustomTheme>()
    const {width, fontScale} = useWindowDimensions()
    const compactTabs = width / fontScale < 420

    return (
        <Stack.Navigator initialRouteName={'main'} screenOptions={{
          headerShown: false,
          tabBarHideOnKeyboard: true,
          tabBarLabelStyle: compactTabs ? {fontSize: 10} : undefined,
          tabBarStyle: {borderTopWidth: 0, backgroundColor: colors.backdrop},
        }}
        >
            <Stack.Screen
                name={'main'}
                component={BARSDrawer}
                options={{
                  title: 'БАРС',
                    tabBarActiveTintColor: colors.textUnderline,
                  tabBarIcon: ()=>(
                      <View style={{ width: 24, height: 24, alignItems: 'center', justifyContent: 'center' }}>
                          <Text style={{ fontWeight: 'bold', fontSize: 32, color: colors.text, lineHeight: 24, paddingTop: Platform.OS === "ios" ? 8 : 0 }}>
                              Б
                          </Text>
                      </View>
                  )
                }}
            />
            <Stack.Screen
                name="mail"
                component={MailScreen}
                options={{
                  title: 'Почта',
                  tabBarActiveTintColor: colors.textUnderline,
                  tabBarIcon: () => <FIcon name="mail" size={25} color={colors.text}/>,
                }}
            />
            <Stack.Screen
                  name={'map'}
                  component={MapScreen}
                  options={{
                      title: 'Карта',
                      tabBarActiveTintColor: colors.textUnderline,
                      tabBarIcon: ()=><FIcon name={'map-pin'} adjustsFontSizeToFit size={25} style={{color: colors.text}}/>
                  }}
            />
            <Stack.Screen
                name={'qr'}
                component={QRCodeScanner}
                options={{
                  title: 'QR-Сканер',
                  tabBarLabel: compactTabs ? 'QR' : undefined,
                  tabBarAccessibilityLabel: 'QR-сканер',
                  tabBarActiveTintColor: colors.textUnderline,
                  tabBarIcon: ()=><MCIcon name={'qrcode-scan'} adjustsFontSizeToFit size={25} style={{color: colors.text}}/>
                }}
            />
            <Stack.Screen
                name={'schedule'}
                component={ScheduleStack}
                options={{
                  title: 'Расписание',
                  tabBarLabel: compactTabs ? ({color}) => (
                    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}
                      style={{color, fontSize: 10, fontWeight: '500', textAlign: 'center'}}>Расписание</Text>
                  ) : undefined,
                  tabBarAccessibilityLabel: 'Расписание',
                    tabBarActiveTintColor: colors.textUnderline,
                  tabBarIcon: ()=><FIcon name={'calendar'} adjustsFontSizeToFit size={25} style={{color: colors.text}}/>
                }}
                />
            <Stack.Screen
                name={'other'}
                component={SettingsStack}
                options={{
                  title: 'Прочее',
                    tabBarActiveTintColor: colors.textUnderline,
                  tabBarIcon: ()=><MtIcon name={'miscellaneous-services'} adjustsFontSizeToFit size={25} style={{color: colors.text}}/>
                }}
            />
        </Stack.Navigator>
    )
}

export default Navigator
