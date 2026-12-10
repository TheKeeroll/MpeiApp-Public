import React from 'react';
import {ActivityIndicator, Alert, BackHandler, Image, Linking, Platform, ScrollView, StyleSheet, Text, View} from 'react-native';
import {useIsFocused, type NavigationProp, type ParamListBase} from '@react-navigation/native';
import {TextInput, useTheme} from 'react-native-paper';
import {useSelector} from 'react-redux';
import {WebView} from 'react-native-webview';
import {SafeAreaView} from 'react-native-safe-area-context';
import Clipboard from '@react-native-clipboard/clipboard';
import type {RootState} from '../../API/Redux/Store';
import BARSAPI from '../../Common/Globals';
import {URLS} from '../../Common/Constants';
import InlineBannerAd from '../../Ads/InlineBannerAd';
import {YANDEX_INLINE_AD_PLACEMENTS} from '../../Ads/AdPlacements';
import {useDeferredInlineAd} from '../../Ads/useDeferredInlineAd';
import {useMailSession, type MailPreview, type MailRowDetails} from '../../Mail/MailSession';
import {attachmentPathFor} from '../../Mail/OfflineInbox';
import type {MailDraft} from '../../Mail/OwaCompose';
import {isDraftsFolder, type MailAttachment, type MailMessage, type MailSummary} from '../../Mail/OwaReader';
import {isPayslipSender, readPayslipAmount} from '../../Mail/PayslipMail';
import {isPrometheusSender, readPrometheusCredentials} from '../../Mail/PrometheusMail';
import {withOpacity, type CustomTheme} from '../../Themes/Themes';
import {NavigationHeader} from '../CommonComponents/DrawerHeader';
import AnimatedActionButton from '../CommonComponents/AnimatedActionButton';
import MailCompose, {type MailReply} from './MailCompose';
import MailInbox, {PrometheusActions, type CredentialField} from './MailInbox';
import MailPdfPage from './MailPdfPage';
import {accentForeground, fileIcon, MailButton, MailCounter, MailIcon, mailInputTheme} from './MailControls';
import {SeasonalExclusion} from '../../Seasonal/SeasonalExclusion';

type OpenAttachment = {name: string; content: MailPreview; page: number};
type OpenMessage = {row: MailSummary; detail: MailMessage; prometheus?: MailRowDetails['prometheus']};

function MailEntry({navigation, focused, error, openWebMail}: {
  navigation: NavigationProp<ParamListBase>;
  focused: boolean;
  error: string;
  openWebMail: (legacy?: boolean) => void;
}) {
  const {colors} = useTheme<CustomTheme>();
  const session = useMailSession();
  const mail = useSelector((state: RootState) => state.Mail);
  const legacy = session.barsLoggedIn && (mail.status === 'LOADED' || BARSAPI.TestMode) && mail.data?.mode === 'legacy'
    ? mail.data : undefined;
  const [expanded, setExpanded] = React.useState(false);
  const [login, setLogin] = React.useState('');
  const [password, setPassword] = React.useState('');
  const inputTheme = mailInputTheme(colors);
  const submit = () => {
    void session.signIn({login, password});
    setPassword('');
  };

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <SeasonalExclusion style={[styles.card, {backgroundColor: colors.surface, borderColor: withOpacity(colors.text, 18)}]}>
        <View style={styles.entryHeading}>
          <View style={[styles.entryIcon, {backgroundColor: withOpacity(colors.textUnderline, 15)}]}>
            <MailIcon name="email-outline" size={30} color={colors.textUnderline}/>
          </View>
          <Text style={[styles.heading, {color: colors.text}]}>Почта ОСЭП МЭИ</Text>
        </View>
        {session.offline ? <Text style={[styles.body, {color: colors.text}]}>
          Подключитесь к интернету, чтобы войти в почту и открыть письма для офлайн-доступа.
        </Text> : <>{legacy ? <>
          <View style={styles.legacyCounter}>
            <Text style={[styles.body, {color: colors.text}]}>Непрочитанных писем</Text>
            <MailCounter value={legacy.unreadCount} unread/>
          </View>
          <AnimatedActionButton title="Открыть веб-почту" icon="open-in-new" visible={focused} style={styles.mainAction}
            foregroundColor={accentForeground(colors.accent)} onPress={() => openWebMail(true)}/>
          <Text style={[styles.body, {color: colors.text}]}>
            Ваш ящик ОСЭП МЭИ старого образца и поэтому полноценная работа с ним в приложении в настоящий момент не поддерживается
          </Text>
        </> : session.barsLoggedIn ? (
          <MailButton label="Использовать данные аккаунта БАРС" icon="account-sync-outline" disabled={session.busy}
            onPress={() => void session.signIn(BARSAPI.GetCreds(), true)}/>
        ) : <>
          <Text style={[styles.body, {color: colors.text}]}>Войдите в БАРС, чтобы использовать те же данные для почты.</Text>
          <MailButton label="Перейти ко входу в БАРС" icon="login" onPress={() => navigation.navigate('loginMain')}/>
        </>}
        <View style={[styles.divider, {backgroundColor: withOpacity(colors.text, 16)}]}/>
        <MailButton label="Ввести логин и пароль вручную" icon="account-key-outline" quiet
          endIcon={expanded ? 'chevron-up' : 'chevron-down'} expanded={expanded} onPress={() => setExpanded(value => !value)}/>
        {expanded && <>
          <TextInput theme={inputTheme} textColor={colors.text} label="Логин" value={login} onChangeText={setLogin} mode="outlined"
            autoCapitalize="none" autoCorrect={false} autoComplete="username" editable={!session.busy}/>
          <TextInput theme={inputTheme} textColor={colors.text} label="Пароль" value={password} onChangeText={setPassword} mode="outlined"
            secureTextEntry autoComplete="current-password" editable={!session.busy}/>
          <AnimatedActionButton title={session.busy ? 'Вход…' : 'Войти'} icon="login" visible={focused} style={styles.mainAction}
            foregroundColor={accentForeground(colors.accent)} disabled={!login.trim() || !password || session.busy} onPress={submit}/>
        </>}
        {session.busy && !expanded && <ActivityIndicator accessibilityLabel="Загрузка почты" color={colors.textUnderline}/>}
        {!!error && <Text accessibilityRole="alert" style={{color: colors.text}}>{error}</Text>}</>}
      </SeasonalExclusion>
      {!session.offline && !legacy && <MailButton label="Открыть веб-почту" icon="open-in-new" quiet onPress={() => openWebMail()}/>}
      {focused && !session.offline && <InlineBannerAd placement={legacy ? YANDEX_INLINE_AD_PLACEMENTS.mailLegacy : YANDEX_INLINE_AD_PLACEMENTS.mailEntry}/>}
    </ScrollView>
  );
}

export default function MailScreen({navigation}: {navigation: NavigationProp<ParamListBase>}) {
  const {colors} = useTheme<CustomTheme>();
  const focused = useIsFocused();
  const session = useMailSession();
  const [message, setMessage] = React.useState<OpenMessage>();
  const [attachment, setAttachment] = React.useState<OpenAttachment>();
  const [compose, setCompose] = React.useState<{reply?: MailReply; draft?: MailDraft}>();
  const [opening, setOpening] = React.useState(false);
  const [error, setError] = React.useState('');
  const [feedback, setFeedback] = React.useState('');
  const [details, setDetails] = React.useState(() => new Map<string, MailRowDetails>());
  const messageAd = useDeferredInlineAd(YANDEX_INLINE_AD_PLACEMENTS.mailMessage, 'screen', !!message && !session.offline, !!attachment || !!compose);

  const rememberDetails = React.useCallback((id: string, value: MailRowDetails) => {
    setDetails(current => {
      const updated = new Map(current);
      updated.delete(id);
      updated.set(id, value);
      const oldest = updated.keys().next().value;
      if (updated.size > 120 && oldest !== undefined) updated.delete(oldest);
      return updated;
    });
  }, []);

  const {releaseAttachment} = session;
  const closeAttachment = React.useCallback(() => {
    releaseAttachment();
    setAttachment(undefined);
    setError('');
  }, [releaseAttachment]);
  const closeMessage = React.useCallback(() => {
    setMessage(undefined);
    setError('');
    setFeedback('');
  }, []);

  React.useEffect(() => releaseAttachment, [releaseAttachment]);
  React.useEffect(() => {
    if (!focused || (!message && !attachment)) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!opening) {
        if (attachment) closeAttachment();
        else closeMessage();
      }
      return true;
    });
    return () => back.remove();
  }, [focused, message, attachment, opening, closeAttachment, closeMessage]);
  React.useEffect(() => {
    setMessage(undefined);
    setAttachment(undefined);
    setCompose(undefined);
    setDetails(new Map());
    setError('');
    setFeedback('');
  }, [session.login]);
  React.useEffect(() => {
    if (!session.offline || !message || session.offlineMessages.has(message.row.id)) return;
    closeAttachment();
    closeMessage();
  }, [session.offline, session.offlineMessages, message, closeAttachment, closeMessage]);
  React.useEffect(() => {
    if (!feedback) return;
    const timeout = setTimeout(() => setFeedback(''), 3500);
    return () => clearTimeout(timeout);
  }, [feedback]);

  const openLink = (url: string, failure: string) => {
    setError('');
    void Linking.openURL(url).catch(() => setError(failure));
  };
  const openWebMail = (legacy = false) => openLink(legacy ? URLS.MAIL_LEGACY + '/owa/?ae=Folder&t=IPF.Note'
    : URLS.MAIL_MODERN + '/owa/#path=/mail', 'Не удалось открыть веб-почту.');
  const openPrometheus = () => openLink(URLS.PROMETHEUS_STUDENT, 'Не удалось открыть «Прометей».');

  const openMessage = async (row: MailSummary) => {
    if (opening || session.busy) return;
    setOpening(true);
    setError('');
    setFeedback('');
    try {
      if (session.folders.some(folder => folder.id === session.folderId && isDraftsFolder(folder.name))) {
        setCompose({draft: await session.readDraft(row.id)});
        return;
      }
      const detail = await session.read(row.id);
      const prometheus = isPrometheusSender(detail.sender) || isPrometheusSender(row.sender)
        ? readPrometheusCredentials(detail.text) : undefined;
      setMessage({row, detail, prometheus});
      if (!isPayslipSender(row.sender, row.subject)) rememberDetails(row.id, {attachments: detail.attachments, prometheus});
    } catch {
      setError('Не удалось открыть письмо.');
    } finally {
      setOpening(false);
    }
  };

  const copyValue = (field: CredentialField, value?: string) => {
    if (!value) {
      setError(field === 'login' ? 'В письме не указан логин.' : 'В письме не указан пароль.');
      return;
    }
    Clipboard.setString(value);
    setFeedback(field === 'login' ? 'Логин скопирован.' : 'Пароль скопирован.');
  };

  const inspect = async (row: MailSummary, field?: CredentialField) => {
    if (opening || session.busy) return;
    setError('');
    if (session.offline) {
      const cached = session.offlineMessages.get(row.id);
      if (field && cached) copyValue(field, readPrometheusCredentials(cached.text)?.[field]);
      return;
    }
    const cached = details.get(row.id);
    if (cached) {
      if (field) copyValue(field, cached.prometheus?.[field]);
      return;
    }
    setOpening(true);
    try {
      const result = await session.inspectRow(row);
      rememberDetails(row.id, result);
      if (field) copyValue(field, result.prometheus?.[field]);
    } catch (failure) {
      setError((failure as {code?: string})?.code === 'MAIL_UNREAD' ? 'Не удалось сохранить статус «Непрочитанное».'
        : 'Не удалось загрузить данные письма.');
    } finally {
      setOpening(false);
    }
  };

  const openAttachment = async (name: string, request: Parameters<typeof session.previewAttachment>[0], page = 0) => {
    if (opening) return;
    setOpening(true);
    setError('');
    try {
      const content = await session.previewAttachment(request);
      setAttachment({name, content, page});
      if (message && content.kind === 'text' && isPayslipSender(message.row.sender, message.row.subject)) {
        rememberDetails(message.row.id, {attachments: message.detail.attachments, payout: readPayslipAmount(content.text)});
      }
    } catch (failure) {
      if (session.offline && typeof request !== 'number') await openInAnotherApp(request.path, name);
      else setError((failure as {code?: string})?.code === 'MAIL_ATTACHMENT_SIZE'
        ? 'Файл слишком большой для просмотра в приложении.' : 'Не удалось открыть вложение.');
    } finally {
      setOpening(false);
    }
  };

  const openInAnotherApp = async (path: string, name: string) => {
    try {
      await session.openAttachmentInApp(path, name.replace(/(\.[a-z0-9]{1,8})\s*\([^()]*\)$/i, '$1'));
    } catch (failure) {
      const code = (failure as {code?: string})?.code;
      setError(code === 'MAIL_OPEN_IN' ? 'На устройстве нет приложения для открытия этого файла.'
        : code === 'MAIL_ATTACHMENT_SIZE' ? 'Файл превышает лимит в 12 МБ.' : 'Не удалось открыть вложение.');
    }
  };

  const selectAttachment = async ({name, preview, downloadPath}: MailAttachment) => {
    if (opening || session.busy) return;
    if (preview) return openAttachment(name, preview);
    if (!downloadPath) {
      setError('Вложение недоступно.');
      return;
    }
    setOpening(true);
    setError('');
    try { await openInAnotherApp(downloadPath, name); }
    finally { setOpening(false); }
  };

  const markUnread = async () => {
    if (!message || opening) return;
    setOpening(true);
    setError('');
    try {
      await session.markUnread(message.row.id);
      closeMessage();
    } catch {
      setError('Не удалось пометить письмо непрочитанным.');
    } finally {
      setOpening(false);
    }
  };

  const markAllRead = async () => {
    if (opening || session.busy) return;
    setOpening(true);
    setError('');
    setFeedback('');
    try {
      await session.markAllRead();
      setFeedback('Все входящие письма отмечены как прочитанные.');
    } catch (failure) {
      setError((failure as {code?: string})?.code === 'MAIL_RENEWED' ? 'Сеанс почты восстановлен. Повторите действие.'
        : 'Не удалось отметить все письма как прочитанные.');
    } finally {
      setOpening(false);
    }
  };

  const logout = () => Alert.alert('Выйти из почты?', 'Сохранённые письма и вложения будут удалены с устройства. Для следующего входа потребуется снова выбрать аккаунт или ввести данные.', [
    {text: 'Отмена', style: 'cancel'},
    {text: 'Выйти', style: 'destructive', onPress: () => void session.signOut()},
  ]);

  const restoreTo = message && session.originalFolder?.(message.row.id);
  const changeDeleted = async () => {
    if (!message || opening || session.busy) return;
    setOpening(true);
    setError('');
    try {
      await session.changeDeleted(message.row.id);
      closeMessage();
      setFeedback(session.inDeleted ? 'Письмо восстановлено.' : 'Письмо перемещено в «Удалённые».');
    } catch (failure) {
      setError((failure as {code?: string})?.code === 'MAIL_RENEWED' ? 'Сеанс почты восстановлен. Повторите действие.'
        : session.inDeleted ? 'Не удалось восстановить письмо.' : 'Не удалось подтвердить удаление письма.');
    } finally {
      setOpening(false);
    }
  };

  const changeJunk = async () => {
    if (!message || opening || session.busy) return;
    setOpening(true);
    setError('');
    try {
      await session.changeJunk(message.row.id);
      closeMessage();
      setFeedback(session.junkAction === 'notjunk' ? 'Письмо перемещено во «Входящие».' : 'Письмо перемещено в спам.');
    } catch (failure) {
      setError((failure as {code?: string})?.code === 'MAIL_RENEWED' ? 'Сеанс почты восстановлен. Повторите действие.'
        : 'Не удалось подтвердить перемещение письма.');
    } finally {
      setOpening(false);
    }
  };

  const notice = error || session.error;
  const mainInbox = !attachment && !message && !compose;
  const detail = message?.detail;
  const preview = attachment?.content;
  return (
    <SafeAreaView edges={['left', 'right']} style={[styles.screen, {backgroundColor: colors.background}]}>
      <NavigationHeader navigation={navigation} title="Почта"/>
      {session.login ? <>
        {(opening || notice) && (
          <View style={[styles.status, {backgroundColor: colors.surface}]}>
            {opening && <ActivityIndicator accessibilityLabel="Загрузка" color={colors.textUnderline}/>}
            {!!notice && <Text accessibilityLiveRegion="polite" accessibilityRole="alert"
              style={[styles.statusText, {color: colors.text}]}>{notice}</Text>}
          </View>
        )}
        <View style={mainInbox ? styles.screen : styles.hidden}>
          <MailInbox active={focused && mainInbox} opening={opening} details={details} rememberDetails={rememberDetails}
            openMessage={row => void openMessage(row)} inspect={row => void inspect(row)} copy={(row, field) => void inspect(row, field)}
            openPrometheus={openPrometheus} compose={() => {setError(''); setCompose({});}} logout={logout}
            markAllRead={() => void markAllRead()}/>
        </View>
        {attachment && preview && <>
          <View style={styles.previewHeader}>
            <MailButton label="К письму" icon="arrow-left" quiet disabled={opening} onPress={closeAttachment}/>
            <MailIcon name={fileIcon(attachment.name)} color={colors.textUnderline}/>
            <Text numberOfLines={2} style={[styles.previewTitle, {color: colors.text}]}>{attachment.name}</Text>
          </View>
          {preview.kind === 'pdf' ? (
            <WebView source={{uri: preview.uri}} originWhitelist={['*']}
              onShouldStartLoadWithRequest={({url}) => url === preview.uri} allowingReadAccessToURL={preview.uri}
              javaScriptEnabled={false} sharedCookiesEnabled={false} dataDetectorTypes="none" incognito
              onError={() => setError('Не удалось открыть PDF.')}/>
          ) : preview.kind === 'image' && preview.pageCount !== undefined ? (
            <MailPdfPage key={attachment.page} page={preview} onError={() => setError('Не удалось показать страницу PDF.')}/>
          ) : (
            <ScrollView contentContainerStyle={styles.content} testID="mail-attachment-preview">
              {preview.kind === 'text' ? (
                <ScrollView horizontal contentContainerStyle={[styles.textFile, {backgroundColor: colors.surface}]}>
                  <Text selectable style={[styles.monospace, {color: colors.text}]}>{preview.text}</Text>
                </ScrollView>
              ) : (
                <Image source={{uri: preview.uri}} accessibilityLabel="Предпросмотр вложения" resizeMode="contain"
                  style={{width: '100%', aspectRatio: preview.width / preview.height}}
                  onError={() => setError('Не удалось показать изображение.')}/>
              )}
            </ScrollView>
          )}
          {preview.kind === 'image' && (preview.pageCount ?? 0) > 1 && (
            <View style={styles.previewFooter}>
              <MailButton label="Предыдущий лист" icon="chevron-left" quiet iconOnly disabled={opening || attachment.page === 0}
                onPress={() => void openAttachment(attachment.name, attachment.page - 1, attachment.page - 1)}/>
              <Text style={{color: colors.text}}>{attachment.page + 1} / {preview.pageCount}</Text>
              <MailButton label="Следующий лист" icon="chevron-right" quiet iconOnly
                disabled={opening || attachment.page + 1 === preview.pageCount}
                onPress={() => void openAttachment(attachment.name, attachment.page + 1, attachment.page + 1)}/>
            </View>
          )}
        </>}
        {message && detail && (
          <View ref={messageAd.viewportRef} collapsable={false} onLayout={messageAd.onViewportLayout}
            style={attachment ? styles.hidden : styles.screen}>
          <ScrollView {...messageAd.scrollProps} contentContainerStyle={styles.content}>
            <View style={styles.detailActions}>
              <MailButton label="К списку писем" displayLabel={'К списку\nписем'} icon="arrow-left" quiet style={styles.backToList}
                disabled={opening} onPress={closeMessage}/>
              {!session.offline && <MailButton label="Ответить" icon="reply-outline" style={styles.replyAction} disabled={opening || session.busy} onPress={() => {
                setError('');
                setCompose({reply: {id: message.row.id, sender: detail.sender || message.row.sender || 'Отправитель',
                  subject: detail.subject || message.row.subject || 'Без темы'}});
              }}/>}
              {session.canMarkUnread && <MailButton label="Пометить непрочитанным" icon="email-mark-as-unread" quiet iconOnly
                disabled={opening || session.busy} onPress={() => void markUnread()}/>}
              {!session.offline && !session.inDeleted && <MailButton label="Удалить" icon="delete-outline" quiet iconOnly
                disabled={opening || session.busy} onPress={() => void changeDeleted()}/>}
            </View>
            {!session.offline && session.inDeleted && (restoreTo ? (
              <MailButton label="Восстановить" icon="restore" disabled={opening || session.busy} onPress={() => void changeDeleted()}/>
            ) : <Text style={{color: colors.text}}>Исходная папка неизвестна. Переместить письмо можно в веб-почте.</Text>)}
            {!session.offline && !session.inDeleted && session.junkAction && (
              <MailButton label={session.junkAction === 'notjunk' ? 'Не спам' : 'В спам'}
                icon={session.junkAction === 'notjunk' ? 'email-check-outline' : 'email-alert-outline'} quiet style={styles.junkAction}
                disabled={opening || session.busy} onPress={() => void changeJunk()}/>
            )}
            <View style={[styles.card, {backgroundColor: colors.surface, borderColor: withOpacity(colors.text, 18)}]}>
              <Text accessibilityRole="header" style={[styles.heading, {color: colors.text}]}>
                {detail.subject || message.row.subject || 'Без темы'}
              </Text>
              <View style={styles.sender}>
                <MailIcon name={message.prometheus ? 'torch' : 'account-circle-outline'} color={colors.textUnderline}/>
                <Text style={[styles.senderName, {color: colors.text}]}>{detail.sender || message.row.sender}</Text>
              </View>
              {!!message.row.received && <Text style={{color: withOpacity(colors.text, 76)}}>{message.row.received}</Text>}
              <View style={[styles.divider, {backgroundColor: withOpacity(colors.text, 16)}]}/>
              <Text selectable style={[styles.body, {color: colors.text}]}>{detail.text}</Text>
              {message.prometheus && <PrometheusActions credentials={message.prometheus}
                copy={field => { setError(''); copyValue(field, message.prometheus?.[field]); }}
                open={session.offline ? undefined : openPrometheus} animate={focused}/>}
            </View>
            {detail.attachments.length > 0 && (
              <View style={[styles.card, {backgroundColor: colors.surface, borderColor: withOpacity(colors.text, 18)}]}>
                <Text style={[styles.subheading, {color: colors.text}]}>Вложения</Text>
                {detail.attachments.map((file, index) => {
                  const path = attachmentPathFor(file);
                  if (session.offline && (!path || !session.offlineAttachmentPaths.has(path))) {
                    return <View key={index} style={styles.sender}>
                      <MailIcon name={fileIcon(file.name)} color={colors.textUnderline}/>
                      <Text style={[styles.senderName, {color: colors.text}]}>{file.name} · Недоступно без интернета</Text>
                    </View>;
                  }
                  return <MailButton key={index} icon={fileIcon(file.name)} label={file.name} endIcon={file.preview ? 'chevron-right' : 'open-in-new'}
                    disabled={opening || session.busy} onPress={() => void selectAttachment(file)}/>;
                })}
              </View>
            )}
            {messageAd.banner}
          </ScrollView>
          </View>
        )}
        {compose && <MailCompose {...compose} onClose={() => setCompose(undefined)} onComplete={action => {
          setCompose(undefined);
          setFeedback(action === 'save' ? 'Письмо сохранено в «Черновиках».' : 'Письмо отправлено.');
          if (action === 'send' && session.folderId) void session.refresh();
        }}/>}
        {!!feedback && !notice && <View pointerEvents="none" style={[styles.feedback, {backgroundColor: colors.surface,
          borderColor: withOpacity(colors.text, 30)}]}>
          <Text accessibilityLiveRegion="polite" style={[styles.statusText, {color: colors.text}]}>{feedback}</Text>
        </View>}
      </> : <MailEntry navigation={navigation} focused={focused} error={notice || ''} openWebMail={openWebMail}/>}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1},
  hidden: {display: 'none'},
  content: {width: '100%', maxWidth: 820, alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 16, gap: 12},
  card: {borderRadius: 22, borderWidth: 1, padding: 16, gap: 12},
  entryHeading: {flexDirection: 'row', alignItems: 'center', gap: 12},
  legacyCounter: {flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8},
  entryIcon: {width: 50, height: 50, alignItems: 'center', justifyContent: 'center', borderRadius: 17},
  heading: {fontSize: 23, fontWeight: '700', flexShrink: 1},
  subheading: {fontSize: 18, fontWeight: '700'},
  body: {fontSize: 15, lineHeight: 22},
  mainAction: {flex: 0},
  divider: {height: StyleSheet.hairlineWidth},
  status: {paddingVertical: 8, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8},
  statusText: {flexShrink: 1, fontSize: 14},
  feedback: {position: 'absolute', alignSelf: 'center', bottom: 16, maxWidth: '90%',
    paddingVertical: 8, paddingHorizontal: 15, borderRadius: 16, borderWidth: 1, elevation: 3},
  sender: {flexDirection: 'row', alignItems: 'center', gap: 8},
  senderName: {fontWeight: '600', flexShrink: 1, fontSize: 15},
  detailActions: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 2},
  backToList: {flexShrink: 1},
  replyAction: {flexShrink: 1, marginRight: 'auto'},
  junkAction: {alignSelf: 'flex-end'},
  previewHeader: {flexDirection: 'row', alignItems: 'center', gap: 7, padding: 8},
  previewTitle: {fontWeight: '700', flex: 1},
  previewFooter: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12},
  textFile: {minWidth: '100%', borderRadius: 12, padding: 12},
  monospace: {fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontSize: 13, lineHeight: 18},
});
