import * as React from 'react';
import {DeviceEventEmitter, Platform, StatusBar} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import {DarkTheme as NavigationDark, DefaultTheme as NavigationLight, NavigationContainer} from "@react-navigation/native";
import BARSAPI from "./src/Common/Globals";
import Navigator from "./src/Screens/Navigator";
import {useState} from "react";
import { LoginState } from "./src/API/BARS";
import {GestureHandlerRootView} from "react-native-gesture-handler";
import type { CustomTheme } from "./src/Themes/Themes";
import {AppearanceProvider, useAppAppearance} from './src/Themes/Appearance';
import { Provider as PaperProvider, useTheme } from "react-native-paper";
import LoadingScreen from "./src/Screens/LoadingScreen/LoadingScreen";
import {Provider as ReduxProvider, useSelector} from 'react-redux'
import {Store, type RootState} from "./src/API/Redux/Store";
import {} from './src/Extentions/date_e';
import LoginScreenWrapper, { LoginScreenHeader } from "./src/Screens/Login/LoginScreen";
import AF2Screen from "./src/Screens/Login/AF2Screen";
import MandatoryQuestionnairesScreen from './src/Screens/Login/MandatoryQuestionnairesScreen';
import {AdsProvider, useAds} from "./src/Ads/AdsProvider";
import {LoyaltyProvider} from "./src/Loyalty/LoyaltyProvider";
import TokenBalanceBadge from "./src/Loyalty/TokenBalanceBadge";
import {LOADING_PROGRESS_KEYS} from "./src/Loading/LoadingProgressKeys";
import './src/Vpn/VpnSubscriptionRuntime';
import {useIOSScheduleWidgetSync} from './src/Widgets/useIOSScheduleWidgetSync';
import {useAndroidScheduleWidgetSync} from './src/Widgets/useAndroidScheduleWidgetSync';
import AppUpdateCheck from './src/Updates/AppUpdateCheck';
import {MailSessionProvider} from './src/Mail/MailSession';
import {StoreReviewProvider} from './src/Reviews/StoreReview';
const App: React.FC = () =>{

  const {colors} = useTheme<CustomTheme>()
  const [loggedIn, setLoggedIn] = useState<LoginState>(BARSAPI.LoginState)
  const [updatePending, setUpdatePending] = useState(true);
  const {isPrivacyModalVisible} = useAds();
  const legacyMail = useSelector((state: RootState) =>
    (state.Mail.status === 'LOADED' || BARSAPI.TestMode) && state.Mail.data?.mode === 'legacy');
  useIOSScheduleWidgetSync(loggedIn);
  useAndroidScheduleWidgetSync(loggedIn);
  React.useEffect(() => {
    const subscription = DeviceEventEmitter.addListener('LoginState', (state: LoginState)=>{
      setLoggedIn(state)
    })

    setLoggedIn(BARSAPI.LoginState)

    return () => subscription.remove()
  }, [])

  const renderScreen = () => {
    switch (loggedIn){
      case "NOT_LOGGED_IN" : return <LoginScreenWrapper/>
      case "STUDENTS_NOT_FOUND" : return <LoginScreenWrapper/>
      case "QUESTIONNAIRES_REQUIRED": return <MandatoryQuestionnairesScreen/>
      case "NOT_INITIATED": return <LoadingScreen progressKey={LOADING_PROGRESS_KEYS.appInitialization} fallbackLabel={'Подготовка приложения...'}/>
      case "AUTHENTICATED_LOADING_DATA": return <LoadingScreen progressKey={LOADING_PROGRESS_KEYS.authenticatedData} fallbackLabel={'Получение основных учебных данных...'} showStickyAd/>
      case "NEED_2FA": return (
        <SafeAreaView style={{
          flex: 1,
          backgroundColor: colors.background,
          alignItems: 'center',
        }}>
          <AF2Screen header={<LoginScreenHeader/>} onBack={() => BARSAPI.SetLoginState("NOT_LOGGED_IN")}/>
        </SafeAreaView>
      )
      case "LOGGED_IN": return <Navigator/>
    }
  }
  return <StoreReviewProvider blocked={loggedIn !== 'LOGGED_IN' || updatePending || isPrivacyModalVisible}>
    <MailSessionProvider barsLoggedIn={loggedIn === 'LOGGED_IN'} legacy={legacyMail}>
      {renderScreen()}<AppUpdateCheck loginState={loggedIn} onPendingChange={setUpdatePending}/>
    </MailSessionProvider>
  </StoreReviewProvider>;
}





const ThemedApp: React.FC = () => {
    const {theme} = useAppAppearance();
    const navigationTheme = React.useMemo(() => {
        const base = theme.dark ? NavigationDark : NavigationLight;
        const {background, backdrop, text, textUnderline, notification} = theme.colors;
        return {...base, colors: {...base.colors, primary: textUnderline, background, card: backdrop, text, notification}};
    }, [theme]);
    return <NavigationContainer theme={navigationTheme}>
        {Platform.OS === 'android' && <StatusBar barStyle={theme.dark ? 'light-content' : 'dark-content'}/>}
        <PaperProvider theme={theme}>
            <AdsProvider>
                <App/>
                <TokenBalanceBadge/>
            </AdsProvider>
        </PaperProvider>
    </NavigationContainer>;
};

const AppEntry: React.FC = () => {
    return (
        <SafeAreaProvider>
            <ReduxProvider store={Store}>
                <GestureHandlerRootView style={{flex:1}}>
                    <LoyaltyProvider>
                        <AppearanceProvider><ThemedApp/></AppearanceProvider>
                    </LoyaltyProvider>
                </GestureHandlerRootView>
            </ReduxProvider>
        </SafeAreaProvider>
    );
}

export default AppEntry

