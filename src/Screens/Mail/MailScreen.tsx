import React from 'react';
import {BackHandler, FlatList, Image, Linking, ScrollView, StyleSheet, Text, View} from 'react-native';
import {useIsFocused, type NavigationProp, type ParamListBase} from '@react-navigation/native';
import {Button, TextInput, useTheme} from 'react-native-paper';
import {useSelector} from 'react-redux';
import {WebView} from 'react-native-webview';
import {SafeAreaView} from 'react-native-safe-area-context';
import type {RootState} from '../../API/Redux/Store';
import BARSAPI from '../../Common/Globals';
import {URLS} from '../../Common/Constants';
import InlineBannerAd from '../../Ads/InlineBannerAd';
import StickyBannerSlot from '../../Ads/StickyBannerSlot';
import {YANDEX_INLINE_AD_PLACEMENTS, YANDEX_STICKY_AD_PLACEMENTS} from '../../Ads/AdPlacements';
import {useMailSession, type MailPreview} from '../../Mail/MailSession';
import type {MailMessage} from '../../Mail/OwaReader';
import {withOpacity, type CustomTheme} from '../../Themes/Themes';
import {NavigationHeader} from '../CommonComponents/DrawerHeader';
import AnimatedActionButton from '../CommonComponents/AnimatedActionButton';

const useConfirmedLegacyMail = () => {
  const mail = useSelector((state: RootState) => state.Mail);
  return (mail.status === 'LOADED' || BARSAPI.TestMode) && mail.data?.mode === 'legacy' ? mail.data : undefined;
};

type OpenAttachment = {name: string; content: MailPreview; page: number};

export default function MailScreen({navigation}: {navigation: NavigationProp<ParamListBase>}) {
  const {colors} = useTheme<CustomTheme>();
  const controlTheme = {colors: {
    primary: colors.text,
    onPrimary: colors.background,
    onSurface: colors.text,
    onSurfaceVariant: withOpacity(colors.text, 80),
    outline: withOpacity(colors.text, 48),
  }};
  const inputColors = {theme: controlTheme, textColor: colors.text, activeOutlineColor: colors.textUnderline};
  const focused = useIsFocused();
  const session = useMailSession();
  const legacy = useConfirmedLegacyMail();
  const [expanded, setExpanded] = React.useState(false);
  const [login, setLogin] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [message, setMessage] = React.useState<MailMessage>();
  const [attachment, setAttachment] = React.useState<OpenAttachment>();
  const [opening, setOpening] = React.useState(false);
  const [error, setError] = React.useState('');

  const openWebMail = (legacyMailbox = false) => {
    const url = legacyMailbox ? URLS.MAIL_LEGACY + '/owa/?ae=Folder&t=IPF.Note' : URLS.MAIL_MODERN + '/owa/#path=/mail';
    setError('');
    void Linking.openURL(url).catch(() => setError('Не удалось открыть веб-почту.'));
  };
  const openMessage = async (id: string) => {
    if (opening) return;
    setOpening(true);
    setError('');
    try {
      setMessage(await session.read(id));
    } catch {
      setError('Не удалось открыть письмо.');
    } finally {
      setOpening(false);
    }
  };
  const openAttachment = async (name: string, request: Parameters<typeof session.previewAttachment>[0], page = 0) => {
    if (opening) return;
    setOpening(true);
    setError('');
    try {
      setAttachment({name, content: await session.previewAttachment(request), page});
    } catch (failure) {
      const code = (failure as {code?: string} | null)?.code;
      setError(code === 'MAIL_ATTACHMENT_SIZE'
        ? 'Файл слишком большой для просмотра в приложении.'
        : 'Не удалось открыть вложение.');
    } finally {
      setOpening(false);
    }
  };
  const {releaseAttachment} = session;
  const closeAttachment = React.useCallback(() => {
    releaseAttachment();
    setAttachment(undefined);
    setError('');
  }, [releaseAttachment]);
  React.useEffect(() => releaseAttachment, [releaseAttachment]);
  React.useEffect(() => {
    if (!focused || (!message && !attachment)) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (opening) return true;
      if (attachment) closeAttachment();
      else {
        setMessage(undefined);
        setError('');
      }
      return true;
    });
    return () => back.remove();
  }, [focused, message, attachment, opening, closeAttachment]);

  const logout = () => {
    closeAttachment();
    setMessage(undefined);
    void session.signOut();
  };
  React.useEffect(() => {
    setMessage(undefined);
    setAttachment(undefined);
    setError('');
  }, [session.login]);

  const notice = error || session.error;
  const legacyMailbox = session.barsLoggedIn && legacy;
  return (
    <SafeAreaView edges={['left', 'right']} style={[styles.screen, {backgroundColor: colors.background}]}>
      <NavigationHeader navigation={navigation} title="Почта"/>
      {session.login ? (
        <>
          <View style={styles.account}>
            <Text style={[styles.accountName, {color: colors.text}]}>{session.login}</Text>
            <Button theme={controlTheme} onPress={logout}>Выйти из почты</Button>
          </View>
          {notice ? <Text accessibilityRole="alert" style={[styles.notice, {color: colors.error}]}>{notice}</Text> : null}
          {attachment ? (
            <>
              <Button theme={controlTheme} disabled={opening} onPress={closeAttachment}>К письму</Button>
              <Text numberOfLines={2} style={[styles.notice, {color: colors.text}]}>{attachment.name}</Text>
              {attachment.content.kind === 'pdf' ? (
                <WebView
                  source={{uri: attachment.content.uri}}
                  originWhitelist={['*']}
                  onShouldStartLoadWithRequest={({url}) =>
                    attachment.content.kind === 'pdf' && url === attachment.content.uri}
                  allowingReadAccessToURL={attachment.content.uri}
                  javaScriptEnabled={false}
                  sharedCookiesEnabled={false}
                  dataDetectorTypes="none"
                  incognito
                  onError={() => setError('Не удалось открыть PDF.')}/>
              ) : (
                <ScrollView contentContainerStyle={styles.content}>
                  {attachment.content.kind === 'text'
                    ? <Text selectable style={{color: colors.text}}>{attachment.content.text}</Text>
                    : <Image source={{uri: attachment.content.uri}} accessibilityLabel={attachment.name}
                        resizeMode="contain"
                        style={{width: '100%', aspectRatio: attachment.content.width / attachment.content.height}}
                        onError={() => setError('Не удалось показать изображение.')}/>}
                </ScrollView>
              )}
              {attachment.content.kind === 'image' && (attachment.content.pageCount ?? 0) > 1 && (
                <View style={styles.account}>
                  <Button theme={controlTheme} disabled={opening || attachment.page === 0}
                    onPress={() => void openAttachment(attachment.name, attachment.page - 1, attachment.page - 1)}>Назад</Button>
                  <Text style={{color: colors.text}}>{attachment.page + 1} / {attachment.content.pageCount}</Text>
                  <Button theme={controlTheme} disabled={opening || attachment.page + 1 === attachment.content.pageCount}
                    onPress={() => void openAttachment(attachment.name, attachment.page + 1, attachment.page + 1)}>Далее</Button>
                </View>
              )}
            </>
          ) : message ? (
            <ScrollView contentContainerStyle={styles.content}>
              <Button theme={controlTheme} disabled={opening} onPress={() => {
                setMessage(undefined);
                setError('');
              }}>К списку писем</Button>
              <Text style={[styles.title, {color: colors.text}]}>{message.subject || 'Без темы'}</Text>
              <Text style={{color: colors.text}}>{message.sender}</Text>
              <Text selectable style={{color: colors.text}}>{message.text}</Text>
              {message.attachments.map(({name, preview}, index) => preview
                ? <Button key={index} theme={controlTheme} mode="outlined" icon="paperclip" disabled={opening}
                    onPress={() => void openAttachment(name, preview)}>{name}</Button>
                : <Text key={index} style={{color: colors.text}}>{name}</Text>)}
              {message.attachments.length ? <Button theme={controlTheme} onPress={() => openWebMail()}>Вложения в веб-почте</Button> : null}
              {focused && <InlineBannerAd placement={YANDEX_INLINE_AD_PLACEMENTS.mailMessage}/>}
            </ScrollView>
          ) : (
            <>
              {session.folders.length > 0 && (
                <ScrollView horizontal style={styles.folders} contentContainerStyle={styles.folderItems}>
                  <Button theme={controlTheme} mode={!session.folderId ? 'contained' : 'text'}
                    disabled={session.busy || opening} onPress={() => void session.selectFolder()}>
                    Входящие
                  </Button>
                  {session.folders.filter(folder => !/^входящие$|^inbox$/i.test(folder.name)).map(folder => (
                    <Button key={folder.id} theme={controlTheme} mode={session.folderId === folder.id ? 'contained' : 'text'}
                      disabled={session.busy || opening} onPress={() => void session.selectFolder(folder.id)}>
                      {folder.name}
                    </Button>
                  ))}
                </ScrollView>
              )}
              <FlatList
                data={session.messages}
                keyExtractor={item => item.id}
                refreshing={session.busy}
                onRefresh={() => void session.refresh()}
                ListEmptyComponent={<Text style={[styles.notice, {color: colors.text}]}>В этой папке нет писем</Text>}
                renderItem={({item}) => (
                  <Button mode="text" disabled={opening || session.busy} onPress={() => void openMessage(item.id)}
                    labelStyle={{color: colors.text, fontWeight: item.unread ? '700' : '400'}}>
                    {item.sender ? item.sender + ' · ' : ''}{item.subject || 'Без темы'}
                  </Button>
                )}
              />
              <StickyBannerSlot placement={YANDEX_STICKY_AD_PLACEMENTS.mailInbox}/>
            </>
          )}
        </>
      ) : (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={[styles.title, {color: colors.text}]}>Почта ОСЭП МЭИ</Text>
          {legacyMailbox ? (
            <>
              <Text style={{color: colors.text}}>Непрочитанных писем: {legacyMailbox.unreadCount}</Text>
              <AnimatedActionButton title="Открыть веб-почту" icon="open-in-new" onPress={() => openWebMail(true)}/>
              <Text style={{color: colors.text}}>
                Ваш ящик ОСЭП МЭИ старого образца и поэтому полноценная работа с ним в приложении в настоящий момент не поддерживается
              </Text>
              {focused && <InlineBannerAd placement={YANDEX_INLINE_AD_PLACEMENTS.mailLegacy}/>}
            </>
          ) : (
            <>
              {session.barsLoggedIn ? (
                <Button theme={controlTheme} mode="outlined" disabled={session.busy} onPress={() => void session.signIn(BARSAPI.GetCreds(), true)}>
                  Использовать данные аккаунта БАРС
                </Button>
              ) : (
                <>
                  <Text style={{color: colors.text}}>Войдите в БАРС, чтобы использовать те же данные для почты.</Text>
                  <Button theme={controlTheme} mode="outlined" onPress={() => navigation.navigate('loginMain')}>Перейти ко входу в БАРС</Button>
                </>
              )}
            </>
          )}
          <Button theme={controlTheme} accessibilityState={{expanded}} onPress={() => setExpanded(value => !value)}>
            Ввести логин и пароль вручную
          </Button>
          {expanded && (
            <>
              <TextInput {...inputColors} label="Логин" value={login} onChangeText={setLogin} autoCapitalize="none"
                autoCorrect={false} autoComplete="username" editable={!session.busy} mode="outlined"/>
              <TextInput {...inputColors} label="Пароль" value={password} onChangeText={setPassword} secureTextEntry
                autoComplete="current-password" editable={!session.busy} mode="outlined"/>
              {focused && <AnimatedActionButton title={session.busy ? 'Вход…' : 'Войти'} icon="login"
                disabled={!login.trim() || !password || session.busy}
                onPress={() => {
                  void session.signIn({login, password});
                  setPassword('');
                }}/>}
            </>
          )}
          {notice ? <Text accessibilityRole="alert" style={{color: colors.error}}>{notice}</Text> : null}
          {!legacyMailbox && <Button theme={controlTheme} onPress={() => openWebMail()}>Открыть веб-почту</Button>}
          {focused && !legacyMailbox && <InlineBannerAd placement={YANDEX_INLINE_AD_PLACEMENTS.mailEntry}/>}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1},
  content: {width: '90%', maxWidth: 650, alignSelf: 'center', paddingVertical: 24, gap: 12},
  title: {fontSize: 22, fontWeight: '700'},
  notice: {padding: 12},
  account: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12},
  accountName: {flexShrink: 1, fontWeight: '600'},
  folders: {flexGrow: 0},
  folderItems: {paddingHorizontal: 12, paddingBottom: 8, gap: 4},
});
