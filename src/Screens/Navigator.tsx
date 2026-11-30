import React from "react";
import {createBottomTabNavigator} from "@react-navigation/bottom-tabs";
import {View, Text, Platform} from "react-native";
// @ts-expect-error
import * as FIcon from 'react-native-vector-icons/Feather'
// @ts-expect-error
import * as MCIcon from 'react-native-vector-icons/MaterialCommunityIcons'
// @ts-expect-error
import * as MtIcon from 'react-native-vector-icons/MaterialIcons'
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

    return (
        <Stack.Navigator initialRouteName={'main'} screenOptions={{headerShown: false,
          tabBarStyle:{borderTopWidth: 0, backgroundColor: colors.backdrop}}}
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
                  tabBarIcon: () => <FIcon.default name="mail" size={25} color={colors.text}/>,
                }}
            />
            <Stack.Screen
                  name={'map'}
                  component={MapScreen}
                  options={{
                      title: 'Карта',
                      tabBarActiveTintColor: colors.textUnderline,
                      tabBarIcon: ()=><FIcon.default name={'map-pin'} adjustsFontSizeToFit size={25} style={{color: colors.text}}/>
                  }}
            />
            <Stack.Screen
                name={'qr'}
                component={QRCodeScanner}
                options={{
                  title: 'QR-Сканер',
                  tabBarActiveTintColor: colors.textUnderline,
                  tabBarIcon: ()=><MCIcon.default name={'qrcode-scan'} adjustsFontSizeToFit size={25} style={{color: colors.text}}/>
                }}
            />
            <Stack.Screen
                name={'schedule'}
                component={ScheduleStack}
                options={{
                  title: 'Расписание',
                    tabBarActiveTintColor: colors.textUnderline,
                  tabBarIcon: ()=><FIcon.default name={'calendar'} adjustsFontSizeToFit size={25} style={{color: colors.text}}/>
                }}
                />
            <Stack.Screen
                name={'other'}
                component={SettingsStack}
                options={{
                  title: 'Прочее',
                    tabBarActiveTintColor: colors.textUnderline,
                  tabBarIcon: ()=><MtIcon.default name={'miscellaneous-services'} adjustsFontSizeToFit size={25} style={{color: colors.text}}/>
                }}
            />
        </Stack.Navigator>
    )
}

export default Navigator
