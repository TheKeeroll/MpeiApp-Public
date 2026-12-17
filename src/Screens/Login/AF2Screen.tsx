import {
    Alert,
    BackHandler,
    KeyboardAvoidingView, LayoutAnimation, Linking, Platform, ScrollView,
    Text, TouchableOpacity,
    View,
} from "react-native";
import React, { useCallback, useEffect, useRef, useState } from "react";
import BARSAPI from "../../Common/Globals";
import LoadingScreen from "../LoadingScreen/LoadingScreen";
import {TextInput, useTheme} from "react-native-paper";
import {withOpacity, CustomTheme} from "../../Themes/Themes";
import {isBARSError} from "../../API/Error/Error";
import Button from '../../Login/AuthButton';
import AnimatedActionButton from '../CommonComponents/AnimatedActionButton';
import FaIcon from "@react-native-vector-icons/fontisto/static";
import { ListText } from "../Settings/Components.tsx";
import type { TwoFactorProviderTid } from "../../API/BARS";
import {loadingProgressService} from "../../Loading/LoadingProgressService";
import {LOADING_PROGRESS_KEYS} from "../../Loading/LoadingProgressKeys";

interface AF2ScreenProps {
    onBack: () => void;
    visible?: boolean;
    header?: React.ReactNode;
}

const PROVIDER_CHANGE_DELAY_MS = 3500
const CODE_SENT_TO = 'Код отправлен в '
const VK = 'VK'
const MAX = 'MAX'
const TELEGRAM = 'Telegram'
const ENTER = 'Введите '
const TEMPORARY_CODE = 'временный код'
const TOTP_CODE = 'код из приложения для аутентификации (TOTP)'

const Get2FACodeMessage = (tid: TwoFactorProviderTid): string => {
    switch (tid) {
        case 1:
            return CODE_SENT_TO + TELEGRAM
        case 2:
            return CODE_SENT_TO + VK
        case 3:
            return CODE_SENT_TO + MAX
        case 4:
            return ENTER + TEMPORARY_CODE
        case 5:
            return ENTER + TOTP_CODE
    }
}

const AF2Screen: React.FC<AF2ScreenProps> = ({onBack, visible = true, header}) => {
    const {colors} = useTheme<CustomTheme>()
    const needsNewTemporaryCode = BARSAPI.NeedsNewTemporary2FACode
    const [code, setCode] = useState('')
    const [showLoading, setShowLoading] = useState(false)
    const [showingHelp, setShowingHelp] = useState(false)
    const [codeProviderTid, setCodeProviderTid] = useState<TwoFactorProviderTid>()
    const [isCodeRequestFinished, setIsCodeRequestFinished] = useState(false)
    const [canChangeProvider, setCanChangeProvider] = useState(false)
    const [changingProvider, setChangingProvider] = useState(false)
    const [providersExhausted, setProvidersExhausted] = useState(false)
    const active = useRef(true)
    const busy = useRef(false)

    useEffect(() => {
        active.current = true

        if (!needsNewTemporaryCode) {
            void BARSAPI.WaitFor2FACodeRequest().then(tid => {
                if (!active.current) return
                setCodeProviderTid(tid)
                setIsCodeRequestFinished(true)
            })
        }

        return () => { active.current = false }
    }, [needsNewTemporaryCode])

    useEffect(() => {
        if (!codeProviderTid) return
        const timer = setTimeout(() => setCanChangeProvider(true), PROVIDER_CHANGE_DELAY_MS)
        return () => clearTimeout(timer)
    }, [codeProviderTid])

    const leaveChallenge = useCallback(() => {
        active.current = false
        BARSAPI.CancelTwoFactorLogin()
        onBack()
    }, [onBack])

    useEffect(() => {
        if (!visible) return
        const listener = BackHandler.addEventListener('hardwareBackPress', () => {
            if (showingHelp) setShowingHelp(false)
            else leaveChallenge()
            return true
        })
        return () => listener.remove()
    }, [leaveChallenge, showingHelp, visible])

    const shHCb = ()=> {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut)
        setShowingHelp(p=>!p)
    }

    const changeProvider = async () => {
        if (!canChangeProvider || providersExhausted || busy.current) return
        busy.current = true
        setChangingProvider(true)
        const tid = await BARSAPI.RequestAnother2FAProvider()
        if (!active.current) return

        busy.current = false
        setChangingProvider(false)
        if (tid) {
            setCanChangeProvider(false)
            setCodeProviderTid(tid)
            setCode('')
        } else {
            setProvidersExhausted(true)
        }
    }

    const Help: React.FC<{onBack: ()=>void}> = (props) => {
        const {colors} = useTheme<CustomTheme>()
        return (
          <View style={{flex: 1, width: '90%', maxWidth: 520, alignSelf: 'center', paddingBottom: 12}}>
              <ScrollView style={{flex: 1, width: '100%'}}>
                  <Text style={{padding: '2%', fontSize: 16, fontWeight: 'bold', color: withOpacity(colors.text, 80)}}>
                      Введите код подтверждения из источника, который будет указан - он должен прийти вам через бота БАРС МЭИ в Telegram/MAX, в ЛС ВК от сообщества БАРС МЭИ, либо быть доступен в вашем приложении для аутентификации(TOTP)/быть у вас на руках(если получили временный).
                  </Text>
                  <Text style={{padding: '2%', fontSize: 16, fontWeight: 'bold', color: withOpacity(colors.text, 80)}}>
                      Обычно, код приходит почти сразу, но иногда может потребоваться 10 - 30 секунд.
                  </Text>
                  <Text style={{padding: '2%', fontSize: 16, fontWeight: 'bold', color: withOpacity(colors.warning, 80)}}>
                      Если вы часто долго ждёте код, и у вас привязан Telegram - отвяжите его/привяжите другие провайдеры
                      (из-за блокировок РКН код может не отправляться, но БАРС всё равно долго пытается это сделать, прежде чем пробовать другого провайдера)!
                  </Text>
                  <Text style={{padding: '2%', fontSize: 16, fontWeight: 'bold', color: withOpacity(colors.warning, 80)}}>
                      Если не получается войти с временным кодом, убедитесь, что у него не истёк срок действия!
                  </Text>
                  <Text style={{padding: '2%', fontSize: 16, fontWeight: 'bold', color: withOpacity(colors.warning, 80)}}>
                      Если код приходит, но войти с ним не получается, убедитесь, что на сайте БАРС МЭИ у вас привязан MAX и что он или VK выбран как один из провайдеров!
                  </Text>
                  <Text style={{padding: '2%', fontSize: 16, fontWeight: 'bold', color: withOpacity(colors.warning, 80)}}>
                      Если код не приходит, проверьте возможность его получения!
                      {'\n'}
                      Если на сайте привязали Telegram:
                  </Text>
                  <TouchableOpacity onPress={()=>Linking.openURL('https://t.me/bars_mpei_bot')}>
                      <FaIcon name={'telegram'} adjustsFontSizeToFit size={25} style={{alignSelf: 'center', color: colors.textUnderline}}/>
                      <ListText textStyle={{color: colors.textUnderline, marginBottom: 16}} title={'напишите Telegram-боту\nБАРС МЭИ'}/>
                  </TouchableOpacity>
                  <Text style={{padding: '2%', fontSize: 16, fontWeight: 'bold', color: withOpacity(colors.warning, 80)}}>
                      Если на сайте привязали VK:
                  </Text>
                  <TouchableOpacity onPress={()=>Linking.openURL('https://vk.ru/bars_mpei')}>
                      <FaIcon name={'vk'} adjustsFontSizeToFit size={25} style={{alignSelf: 'center', color: colors.textUnderline}}/>
                      <ListText textStyle={{color: colors.textUnderline, marginBottom: 16}} title={'подпишитесь на группу ВК\nБАРС МЭИ и разрешите\nличные сообщения'}/>
                  </TouchableOpacity>
                  <Text style={{padding: '2%', fontSize: 16, fontWeight: 'bold', color: withOpacity(colors.text, 80)}}>
                      Убедившись, что с этим всё в порядке, перезайдите в приложение и попробуйте ещё раз.
                      {'\n'}
                      Если всё это не помогает, свяжитесь с разработчиком по кнопке "Поддержка".
                  </Text>
              </ScrollView>
              <Button title={'Назад'} onPress={props.onBack} style={{marginTop: 8, alignSelf: 'center', width: '60%', minHeight: 44}}/>
          </View>
        )
    }

    const canEnterCode = needsNewTemporaryCode || codeProviderTid !== undefined
    const handleLogin = () => {
        if (!canEnterCode || !code.trim() || busy.current) return

        busy.current = true
        const progress = loadingProgressService.start(
            LOADING_PROGRESS_KEYS.twoFactor,
            needsNewTemporaryCode ? 'Восстановление входа в БАРС...' : 'Проверка кода подтверждения...',
        )
        LayoutAnimation.configureNext(LayoutAnimation.Presets.linear)
        setShowLoading(true)
        if (!needsNewTemporaryCode) loadingProgressService.advance(progress, 'Получение основных данных студента...')
        void BARSAPI.Login2FA(code.trim()).then(r => {
            if (!active.current || r === 'CANCELLED') {
                loadingProgressService.fail(progress)
                if (active.current) {
                    busy.current = false
                    setShowLoading(false)
                }
                return
            }
            if (r === 'QUESTIONNAIRES_REQUIRED') {
                loadingProgressService.complete(progress)
                return
            }
            if (r === 'STUDENTS_NOT_FOUND') {
                loadingProgressService.complete(progress)
                BARSAPI.EnterStudentsNotFoundState()
                return
            }
            if (r === 'ONLINE') {
                loadingProgressService.complete(progress)
                void BARSAPI.LoadOnlineData()
            }
        }, (e: any) => {
            loadingProgressService.fail(progress)
            if (!active.current) return
            busy.current = false
            LayoutAnimation.configureNext(LayoutAnimation.Presets.linear)
            setShowLoading(false)
            if (!needsNewTemporaryCode && isBARSError(e)
                && e.message.includes("Не удалось войти с использованием двухфакторной аутентификации")) {
                Alert.alert('Ошибка!', e.message)
                leaveChallenge()
            } else {
                Alert.alert('Ошибка!', isBARSError(e) ? e.message : e.toString())
            }
        })
    }

    const backButton = <Button title={needsNewTemporaryCode ? 'К обычному входу' : 'Назад'} onPress={leaveChallenge}
        style={{minHeight: 44, padding: 8, alignSelf: 'flex-start', width: needsNewTemporaryCode ? '100%' : '50%'}}/>
    if (showLoading) {
        const loading = <LoadingScreen progressKey={LOADING_PROGRESS_KEYS.twoFactor} fallbackLabel={'Проверка кода подтверждения...'}/>
        if (!needsNewTemporaryCode) return loading
        return <View style={{flex: 1, width: '100%'}}>
            {loading}
            <View style={{width: '90%', maxWidth: 400, alignSelf: 'center', paddingBottom: 16}}>{backButton}</View>
        </View>
    }
    if (showingHelp) return <Help onBack={shHCb}/>

    const canSubmit = Boolean(canEnterCode && code.trim() && !changingProvider)
    const codeRequestMessage = needsNewTemporaryCode
        ? 'Введите новый временный код, чтобы восстановить доступ к БАРС. Для входа используются сохранённые логин и пароль.'
        : codeProviderTid
            ? Get2FACodeMessage(codeProviderTid)
            : isCodeRequestFinished
                ? 'Не удалось запросить код подтверждения.'
                : 'Запрашиваем код подтверждения…'

    return (
        <KeyboardAvoidingView style={{flex: 1, width: '100%'}} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            style={{flex: 1, width: '100%'}}
            contentContainerStyle={{flexGrow: 1, alignItems: 'center', paddingBottom: 24}}
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            keyboardShouldPersistTaps="handled"
          >
          {header}
          <View style={{width: '90%', maxWidth: 400, paddingTop: 16, gap: 12}}>
            <Text style={{
                fontWeight: 'bold',
                fontSize: 20,
                color: withOpacity(colors.text, 90),
                textAlign: 'center'
            }}>
                {needsNewTemporaryCode ? 'Временный код устарел' : 'Двухфакторная аутентификация'}
            </Text>
            <Text style={{
                fontSize: 16,
                fontWeight: 'bold',
                color: withOpacity(canEnterCode ? colors.text : colors.warning, 85),
                textAlign: 'center'
            }}>
                {codeRequestMessage}
            </Text>
            <TextInput
                onChangeText={t => setCode(t)}
                value={code}
                editable={canEnterCode && !changingProvider}
                textColor={colors.text}
                placeholder={needsNewTemporaryCode ? 'Новый временный код' : 'Код подтверждения'}
                keyboardType={'number-pad'}
                placeholderTextColor={withOpacity(colors.text, 40)}
                underlineColor={colors.text}
                activeUnderlineColor={colors.textUnderline}
                onSubmitEditing={handleLogin}
                style={{backgroundColor: colors.background, borderRadius: 0}}
                theme={{colors}}
            />
            <View style={{flexDirection: 'row', gap: 12}}>
                <AnimatedActionButton disabled={!canSubmit} icon="login" title="Войти"
                    visible={visible} onPress={handleLogin}/>
                {!needsNewTemporaryCode && <Button icon={'question'} onPress={shHCb} style={{width: 56, minHeight: 56}}/>}
            </View>
            {!needsNewTemporaryCode && codeProviderTid && <Button
                title={changingProvider ? 'Запрашиваем код…' : 'Запросить через другого провайдера'}
                disabled={!canChangeProvider || changingProvider || providersExhausted}
                onPress={() => { void changeProvider() }}
                style={{minHeight: 48, padding: 8}}
            />}
            {providersExhausted && <Text accessibilityLiveRegion="polite" style={{textAlign: 'center', color: colors.warning}}>
                Других доступных провайдеров нет
            </Text>}
            {backButton}
          </View>
          </ScrollView>
        </KeyboardAvoidingView>
    )
}

export default AF2Screen;
