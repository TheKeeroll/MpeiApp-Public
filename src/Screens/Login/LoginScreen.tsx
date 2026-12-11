import {
    Alert,
    KeyboardAvoidingView, LayoutAnimation, Platform, ScrollView,
    Text,
    TouchableOpacity,
    useWindowDimensions,
    View,
} from "react-native";
import { SafeAreaView } from 'react-native-safe-area-context';
import {loadingProgressService} from "../../Loading/LoadingProgressService";
import {LOADING_PROGRESS_KEYS} from "../../Loading/LoadingProgressKeys";
import React, {useRef, useState} from "react";
import BARSAPI from "../../Common/Globals";
import LoadingScreen from "../LoadingScreen/LoadingScreen";
import {TextInput, useTheme} from "react-native-paper";
import {withOpacity, CustomTheme} from "../../Themes/Themes";
import {isBARSError} from "../../API/Error/Error";
import MapScreen from "../Map/MapScreen";
import {openSupportChat} from "../Settings/Components";
import {createBottomTabNavigator} from "@react-navigation/bottom-tabs";
import {useIsFocused} from '@react-navigation/native';
import FIcon from "@react-native-vector-icons/feather/static";
import MtIcon from "@react-native-vector-icons/material-icons/static";
import SettingsStack from "../Settings/SettingsStack.tsx";
import AF2Screen from "./AF2Screen";
import {GuestScheduleStack} from "../Schedule/ScheduleStack";
import CompactTabLabel from '../CommonComponents/CompactTabLabel';
import MailScreen from '../Mail/MailScreen';
import {maskSavedPassword} from "../../Login/StudentAccountState";
import {HelpAccordion, openBarsRegistration} from '../../Login/LoginHelp';
import Button from '../../Login/AuthButton';
import AnimatedActionButton from '../CommonComponents/AnimatedActionButton';

export {default as Button} from '../../Login/AuthButton';

const Stack = createBottomTabNavigator()

type HelpSection = 'credentials' | 'twoFactor' | 'guestAccess' | 'privacy' | 'support'

const Help: React.FC<{onBack: ()=>void}> = (props) => {
    const {colors} = useTheme<CustomTheme>()
    const [expandedSection, setExpandedSection] = useState<HelpSection>()

    const toggleSection = (section: HelpSection) => {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut)
        setExpandedSection(current => current === section ? undefined : section)
    }

    const paragraphStyle = {fontSize: 15, lineHeight: 22, color: withOpacity(colors.text, 85), marginBottom: 12}
    const warningStyle = {...paragraphStyle, color: withOpacity(colors.warning, 90)}
    return (
        <View style={{flex: 1, width: '90%', maxWidth: 520, alignSelf: 'center', paddingBottom: 12}}>
            <ScrollView style={{flex: 1, width: '100%'}} contentContainerStyle={{paddingVertical: '2%'}}>
                <Text style={{fontSize: 20, fontWeight: 'bold', color: colors.text, marginBottom: 8}}>Добро пожаловать!</Text>
                <Text style={{fontSize: 16, lineHeight: 23, color: withOpacity(colors.text, 85), marginBottom: 18}}>
                    Для работы с личными данными нужны логин и пароль БАРС. Они сохраняются только на устройстве, чтобы не вводить их при каждом запуске. Карта с навигатором и поиск расписания доступны и без входа.
                </Text>

                <HelpAccordion title={'Где взять логин и пароль БАРС?'} expanded={expandedSection === 'credentials'} onPress={() => toggleSection('credentials')}>
                    <Text style={paragraphStyle}>
                        Проверьте личный кабинет абитуриента на сайте приёмной комиссии. Важно: логин и пароль от него не подходят для БАРС — это разные системы.
                    </Text>
                    <Text style={paragraphStyle}>
                        Проверьте основную почту и папку «Спам». Вам могли прислать приветственное сообщение с логином и идентификационным номером.
                    </Text>
                    <Text style={paragraphStyle}>
                        Если эти данные есть, зарегистрируйтесь в БАРС, чтобы получить пароль.
                    </Text>
                    <Button title={'Зарегистрироваться в БАРС'} onPress={openBarsRegistration} style={{width: '100%', aspectRatio: 4.8, marginBottom: 14}}/>
                    <Text style={warningStyle}>
                        Не рассчитывайте на активацию через 20 минут: на практике ожидание занимает минимум сутки, а иногда и неделю.
                    </Text>
                    <Text style={{...paragraphStyle, marginBottom: 0}}>
                        Если этот путь не подходит и других сведений вам не передали, дождитесь информации от старосты или представителей вуза и периодически проверяйте личный кабинет приёмной комиссии. Доступ могут выдать уже после начала учёбы, в том числе не на первой учебной неделе: единого способа для всех групп нет.
                    </Text>
                </HelpAccordion>

                <HelpAccordion title={'Как работает двухфакторная аутентификация?'} expanded={expandedSection === 'twoFactor'} onPress={() => toggleSection('twoFactor')}>
                    <Text style={paragraphStyle}>
                        Если в вашем аккаунте включена 2ФА, MpeiApp запросит код подтверждения и подскажет, где его искать: в VK, MAX, Telegram, приложении-аутентификаторе или среди временных кодов.
                    </Text>
                    <Text style={paragraphStyle}>
                        Обычно код приходит быстро, но иногда нужно подождать 10–30 секунд. По причинам на стороне БАРС запрос 2ФА может потребоваться при каждом входе.
                    </Text>
                    <Text style={{...warningStyle, marginBottom: 0}}>
                        Если код приходит, но вход не выполняется, проверьте на сайте БАРС привязанные способы 2ФА и выбранных провайдеров. Временный код должен быть действующим.
                    </Text>
                </HelpAccordion>

                <HelpAccordion title={'Что доступно без входа?'} expanded={expandedSection === 'guestAccess'} onPress={() => toggleSection('guestAccess')}>
                    <Text style={{...paragraphStyle, marginBottom: 0}}>
                        Без аккаунта остаются доступны 3D-карта с навигатором и поиск расписаний. Перейдите на соответствующие вкладки внизу экрана.
                    </Text>
                </HelpAccordion>

                <HelpAccordion title={'Конфиденциальность и реклама'} expanded={expandedSection === 'privacy'} onPress={() => toggleSection('privacy')}>
                    <Text style={paragraphStyle}>
                        По умолчанию MpeiApp не передаёт личные сведения разработчику или посторонним лицам. Данные БАРС нужны приложению только для работы ваших экранов.
                    </Text>
                    <Text style={{...paragraphStyle, marginBottom: 0}}>
                        При отдельном согласии в рекламные интеграции могут передаваться приблизительные данные о поле и возрасте, а геопозиция — только если вы разрешили её для карты.
                    </Text>
                </HelpAccordion>

                <HelpAccordion title={'Нужна помощь?'} expanded={expandedSection === 'support'} onPress={() => toggleSection('support')}>
                    <Text style={{...paragraphStyle, marginBottom: 0}}>
                        Если что-то не получается, закройте справку и нажмите «Поддержка» на экране входа. Там можно сообщить о проблеме, задать вопрос или предложить улучшение.
                    </Text>
                </HelpAccordion>
            </ScrollView>
            <Button title={'Назад'} onPress={props.onBack} style={{marginTop: 8, alignSelf: 'center', width: '60%', minHeight: 44}}/>
        </View>
    )
}

export const LoginScreenHeader: React.FC = () => {
  const {colors} = useTheme<CustomTheme>()
  return (
    <View style={{ width: '85%', maxWidth: 400, alignItems: 'center' }}>
      <Text style={{
        fontWeight: 'bold',
        fontSize: 48,
        marginBottom: '5%',
        color: withOpacity(colors.text, 90),
        textAlign: 'center',
        flexWrap: 'wrap'
      }}>
        MpeiApp
      </Text>
      <View style={{width: '100%', flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap'}}>
        <Text style={{fontWeight: 'bold', fontSize: 20, color: withOpacity(colors.text, 40)}}>Кроссплатформенный </Text>
        <Text style={{fontWeight: 'bold', fontSize: 20, color: withOpacity(colors.text, 90)}}>БАРС</Text>
      </View>
      <View style={{width: '100%', flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap'}}>
        <Text style={{fontWeight: 'bold', fontSize: 20, color: withOpacity(colors.text, 40)}}>c </Text>
        <Text style={{fontWeight: 'bold', fontSize: 20, color: withOpacity(colors.text, 90)}}>расписанием</Text>
        <Text style={{fontWeight: 'bold', fontSize: 20, color: withOpacity(colors.text, 40)}}> и </Text>
        <Text style={{fontWeight: 'bold', fontSize: 20, color: withOpacity(colors.text, 90)}}>картой </Text>
      </View>
      <View style={{width: '100%', flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap'}}>
        <Text style={{fontWeight: 'bold', fontSize: 20, color: withOpacity(colors.text, 90)}}>в кармане</Text>
        <Text style={{fontWeight: 'bold', fontSize: 20, color: withOpacity(colors.text, 40)}}>.</Text>
      </View>
    </View>
  )
}

const StudentsNotFoundPanel: React.FC = () => {
    const {colors} = useTheme<CustomTheme>()
    const credentials = BARSAPI.GetCreds()
    const [isRetrying, setIsRetrying] = useState(false)

    const retry = () => {
        if (isRetrying) return

        LayoutAnimation.configureNext(LayoutAnimation.Presets.linear)
        setIsRetrying(true)
        void BARSAPI.RetryStudentAccountCheck()
    }

    return (
        <View style={{width: '90%', maxWidth: 400, marginTop: 24}}>
            <View
                accessible
                accessibilityLabel={`Сохранённые данные аккаунта. Логин: ${credentials.login}. Пароль скрыт.`}
                style={{backgroundColor: colors.surface, borderRadius: 15, padding: '5%', marginBottom: '6%'}}
            >
                <Text style={{fontWeight: 'bold', fontSize: 15, color: withOpacity(colors.text, 65), marginBottom: '2%'}}>Логин</Text>
                <Text selectable={false} style={{fontSize: 18, fontWeight: 'bold', color: colors.text, marginBottom: '5%'}}>{credentials.login}</Text>
                <Text style={{fontWeight: 'bold', fontSize: 15, color: withOpacity(colors.text, 65), marginBottom: '2%'}}>Пароль</Text>
                <Text
                    accessible={false}
                    selectable={false}
                    style={{fontSize: 18, fontWeight: 'bold', color: colors.text}}
                >
                    {maskSavedPassword(credentials.password)}
                </Text>
            </View>
            <Text style={{fontSize: 16, lineHeight: 23, color: withOpacity(colors.text, 90), marginBottom: '8%'}}>
                Вход в аккаунт БАРС выполнен, но не найдено ни одного Личного Кабинета студента. Если вы недавно поступили в МЭИ, то это нормально — вуз ещё не успел всё подготовить, просто пробуйте снова через несколько дней. Если проблема сохранится дольше пары недель — свяжитесь с разработчиком.
            </Text>
            <Button
                title={'Проверить снова'}
                disabled={isRetrying}
                onPress={retry}
                style={{width: '100%', aspectRatio: 4.8, marginBottom: '4%'}}
            />
            <Button
                title={'Выйти из аккаунта'}
                disabled={isRetrying}
                onPress={() => BARSAPI.Logout()}
                style={{width: '100%', aspectRatio: 4.8}}
            />
        </View>
    )
}

const LoginScreen: React.FC = () => {
    const {colors} = useTheme<CustomTheme>()
    const focused = useIsFocused()
    const [login, setLogin] = useState('')
    const [password, setPassword] = useState('')
    const [showingHelp, setShowingHelp] = useState(false)
    const [showLoading, setShowLoading] = useState(false)
    const [showingAF2, setShowingAF2] = useState(false)
    const submitting = useRef(false)
    const canSubmit = Boolean(login.trim() && password)

    const toggleHelp = () => {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut)
        setShowingHelp(value => !value)
    }

    const handleLogin = async () => {
        if (!canSubmit || submitting.current) return
        submitting.current = true
        const progress = loadingProgressService.start(LOADING_PROGRESS_KEYS.login, 'Проверка логина и пароля...')
        LayoutAnimation.configureNext(LayoutAnimation.Presets.linear)
        setShowLoading(true)
        try {
            loadingProgressService.advance(progress, 'Запрос к БАРС...')
            const result = await BARSAPI.Login({login: login.trim(), password})
            if (result === 'CANCELLED') {
                loadingProgressService.fail(progress)
                setShowLoading(false)
                return
            }
            loadingProgressService.complete(progress)
            if (result === 'NEED_2FA') {
                LayoutAnimation.configureNext(LayoutAnimation.Presets.linear)
                setShowLoading(false)
                setShowingAF2(true)
            } else if (result === 'STUDENTS_NOT_FOUND') {
                BARSAPI.EnterStudentsNotFoundState()
            } else if (result === 'ONLINE') {
                void BARSAPI.LoadOnlineData()
            }
        } catch (error) {
            loadingProgressService.fail(progress)
            LayoutAnimation.configureNext(LayoutAnimation.Presets.linear)
            setShowLoading(false)
            Alert.alert('Ошибка!', isBARSError(error) ? error.message : String(error))
            BARSAPI.SetLoginState('NOT_LOGGED_IN')
        } finally {
            submitting.current = false
        }
    }

    const renderContent = () => {
        if (showLoading) return <LoadingScreen progressKey={LOADING_PROGRESS_KEYS.login} fallbackLabel="Проверка логина и пароля..."/>
        if (showingAF2) return <AF2Screen
            visible={focused}
            header={<LoginScreenHeader/>}
            onBack={() => {
                LayoutAnimation.configureNext(LayoutAnimation.Presets.linear)
                setShowingAF2(false)
            }}
        />
        if (showingHelp) return <Help onBack={toggleHelp}/>
        if (BARSAPI.LoginState === 'STUDENTS_NOT_FOUND') return (
            <ScrollView style={{width: '100%'}} contentContainerStyle={{alignItems: 'center', paddingBottom: 24}}>
                <LoginScreenHeader/>
                <StudentsNotFoundPanel/>
            </ScrollView>
        )
        return (
            <KeyboardAvoidingView style={{flex: 1, width: '100%'}} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <ScrollView
                    contentContainerStyle={{alignItems: 'center', paddingBottom: 24}}
                    keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
                    keyboardShouldPersistTaps="handled"
                >
                    <LoginScreenHeader/>
                    <View style={{width: '90%', maxWidth: 400, marginTop: 24, gap: 12}}>
                        <TextInput
                            onChangeText={setLogin}
                            value={login}
                            textColor={colors.text}
                            placeholder="Логин"
                            textContentType="username"
                            autoCapitalize="none"
                            placeholderTextColor={withOpacity(colors.text, 40)}
                            underlineColor={colors.text}
                            activeUnderlineColor={colors.textUnderline}
                            style={{backgroundColor: colors.background, borderRadius: 0}}
                            theme={{colors}}
                        />
                        <TextInput
                            onChangeText={setPassword}
                            value={password}
                            textColor={colors.text}
                            placeholder="Пароль"
                            textContentType="password"
                            secureTextEntry
                            onSubmitEditing={() => { void handleLogin() }}
                            placeholderTextColor={withOpacity(colors.text, 40)}
                            underlineColor={colors.text}
                            activeUnderlineColor={colors.textUnderline}
                            style={{backgroundColor: colors.background, borderRadius: 0}}
                            theme={{colors}}
                        />
                        <View style={{flexDirection: 'row', gap: 12}}>
                            <AnimatedActionButton icon="login" title="Войти" disabled={!canSubmit} visible={focused}
                                onPress={() => { void handleLogin() }}/>
                            <Button icon="question" onPress={toggleHelp} style={{width: 56, minHeight: 56}}/>
                        </View>
                        <Button title="Поддержка" onPress={() => openSupportChat('vk')}
                            style={{alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 16}}/>
                        <View style={{flexDirection: 'row'}}>
                            <Text style={{fontWeight: 'bold', color: withOpacity(colors.text, 30)}}>Версия: </Text>
                            <Text style={{fontWeight: 'bold', color: withOpacity(colors.text, 90)}}>{require('../../../package.json').version}</Text>
                        </View>
                    </View>
                </ScrollView>
            </KeyboardAvoidingView>
        )
    }

    return (
        <SafeAreaView edges={['top', 'left', 'right']} style={{flex: 1, backgroundColor: colors.background, alignItems: 'center'}}>
            {renderContent()}
        </SafeAreaView>
    )
}

const LoginScreenWrapper : React.FC = () => {
    const {colors} = useTheme<CustomTheme>()
    const {width, fontScale} = useWindowDimensions()
    const compactTabs = width / fontScale < 350;
    return (
        <Stack.Navigator
            initialRouteName={'loginMain'}
            screenOptions={{
                headerShown: false,
                tabBarHideOnKeyboard: true,
                tabBarLabel: compactTabs ? CompactTabLabel : undefined,
                tabBarStyle: {borderTopWidth: 0, backgroundColor: colors.backdrop},
            }}
        >
            <Stack.Screen
                name={'loginMain'}
                component={LoginScreen}
                options={{
                    title: 'Вход',
                    tabBarActiveTintColor: colors.textUnderline,
                    tabBarIcon: ()=><FIcon name={'log-in'} adjustsFontSizeToFit size={25} style={{color: colors.text}}/>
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
                name={'schedule'}
                component={GuestScheduleStack}
                options={{
                    title: 'Расписание',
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

export default LoginScreenWrapper


