import React from 'react';
import {ActivityIndicator, Alert, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View} from 'react-native';
import {TextInput, useTheme} from 'react-native-paper';
import {SafeAreaProvider, SafeAreaView} from 'react-native-safe-area-context';
import {YANDEX_INLINE_AD_PLACEMENTS} from '../../Ads/AdPlacements';
import {useDeferredInlineAd} from '../../Ads/useDeferredInlineAd';
import {useMailSession} from '../../Mail/MailSession';
import {inboxRecipients, isMailAddress, type MailDraft} from '../../Mail/OwaCompose';
import type {OutgoingFile} from '../../Mail/OwaDialogs';
import {withOpacity, type CustomTheme} from '../../Themes/Themes';
import AnimatedActionButton from '../CommonComponents/AnimatedActionButton';
import {accentForeground, fileIcon, MailButton, MailIcon, mailInputTheme} from './MailControls';

export type MailReply = {id: string; sender: string; subject: string};
const ModalSafeArea = Platform.OS === 'ios' ? SafeAreaProvider : React.Fragment;

const submitError = (error: unknown, save: boolean) => {
  switch ((error as {code?: string})?.code) {
    case 'MAIL_COMPOSE': return 'Не удалось подготовить письмо. Попробуйте ещё раз.';
    case 'MAIL_UPLOAD': return 'Не удалось прикрепить файлы. Сохранённое письмо можно проверить в «Черновиках».';
    case 'MAIL_RENEWED': return `Сеанс почты восстановлен. Повторите ${save ? 'сохранение' : 'отправку'}.`;
    case 'MAIL_SEND_REJECTED': return 'Почта отклонила отправку. Проверьте адрес получателя.';
    case 'MAIL_HTTP_401': return 'Сеанс почты истёк. Войдите в почту снова.';
    default: return save ? 'Не удалось подтвердить сохранение. Проверьте папку «Черновики» перед повтором.'
      : 'Не удалось подтвердить отправку. Проверьте папку «Отправленные» перед повтором.';
  }
};

export default function MailCompose({reply, draft, onClose, onComplete}: {
  reply?: MailReply; draft?: MailDraft; onClose: () => void; onComplete: (action: 'send' | 'save') => void;
}) {
  const {colors} = useTheme<CustomTheme>();
  const {fontScale} = useWindowDimensions();
  const actionScale = Math.max(1, fontScale);
  const {offline, firstInbox, resolveRecipient, sendMessage, saveDraft, pickOutgoingFiles, releaseOutgoingFile} = useMailSession();
  const inlineAd = useDeferredInlineAd(YANDEX_INLINE_AD_PLACEMENTS.mailCompose, 'screen', !offline);
  const [recipient, setRecipient] = React.useState(draft?.recipient ?? '');
  const [subject, setSubject] = React.useState(draft?.subject ?? '');
  const [text, setText] = React.useState(draft?.text ?? '');
  const [expanded, setExpanded] = React.useState(false);
  const [error, setError] = React.useState('');
  const [working, setWorking] = React.useState<'lookup' | 'send' | 'save' | 'pick'>();
  const [files, setFiles] = React.useState<OutgoingFile[]>([]);
  const staged = React.useRef<OutgoingFile[]>([]);
  const mounted = React.useRef(false);
  const pending = React.useRef(false);
  const contacts = React.useMemo(() => inboxRecipients(firstInbox?.messages ?? []), [firstInbox?.messages]);
  const theme = mailInputTheme(colors);
  const title = reply ? 'Ответить' : draft ? 'Черновик' : 'Новое письмо';
  const savedAttachments = draft?.attachments.length ?? 0;
  const attachmentLimitMessage = 'Не удалось добавить файлы. Можно прикрепить до 10 файлов общим размером до 10 МБ.';
  React.useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      staged.current.forEach(file => releaseOutgoingFile(file.id));
      staged.current = [];
    };
  }, [releaseOutgoingFile]);

  const attachFiles = async () => {
    if (pending.current) return;
    pending.current = true;
    Keyboard.dismiss();
    setWorking('pick');
    setError('');
    try {
      const selected = await pickOutgoingFiles();
      const exceedsCount = savedAttachments + staged.current.length + selected.length > 10;
      if (!mounted.current || exceedsCount) {
        selected.forEach(file => releaseOutgoingFile(file.id));
        if (mounted.current) setError(attachmentLimitMessage);
        return;
      }
      staged.current = [...staged.current, ...selected];
      setFiles(staged.current);
    } catch {
      if (mounted.current) setError(attachmentLimitMessage);
    } finally {
      pending.current = false;
      if (mounted.current) setWorking(undefined);
    }
  };

  const removeFile = (id: string) => {
    releaseOutgoingFile(id);
    staged.current = staged.current.filter(file => file.id !== id);
    setFiles(staged.current);
  };

  const chooseRecipient = async (id: string) => {
    if (offline || pending.current) return;
    pending.current = true;
    setWorking('lookup');
    setExpanded(false);
    setError('');
    try {
      setRecipient(await resolveRecipient(id));
    } catch (failure) {
      const code = (failure as {code?: string})?.code;
      setError(code === 'MAIL_UNREAD' ? 'Не удалось восстановить отметку «Непрочитанное». Введите адрес вручную.'
        : 'Не удалось получить адрес отправителя. Введите его вручную.');
    } finally {
      pending.current = false;
      setWorking(undefined);
    }
  };

  const resolved = !!draft?.recipients.length;
  const canSend = (!!text.trim() || files.length > 0 || !!draft?.attachments.length) &&
    (reply !== undefined || isMailAddress(recipient.trim()) || (resolved && !recipient.trim()));
  const dirty = recipient !== (draft?.recipient ?? '') || subject !== (draft?.subject ?? '') ||
    text !== (draft?.text ?? '') || files.length > 0;
  const canSave = dirty && (!!draft || !!recipient.trim() || !!subject.trim() || !!text.trim() || files.length > 0);
  const submit = async (action: 'send' | 'save') => {
    if (offline || pending.current || (action === 'send' ? !canSend : !canSave)) return;
    pending.current = true;
    setWorking(action);
    setError('');
    Keyboard.dismiss();
    try {
      const outgoing = reply ? {replyTo: reply.id, subject: reply.subject, text}
        : {recipient: recipient.trim(), subject, text, ...(draft && {draftId: draft.id})};
      await (action === 'send' ? sendMessage : saveDraft)({...outgoing, ...(files.length > 0 && {files})});
      if (mounted.current) onComplete(action);
    } catch (failure) {
      if (mounted.current) setError(submitError(failure, action === 'save'));
    } finally {
      pending.current = false;
      if (mounted.current) setWorking(undefined);
    }
  };

  const dismiss = () => {
    if (pending.current) return;
    if (!canSave) {
      onClose();
      return;
    }
    Alert.alert('Закрыть письмо?', offline ? 'Для сохранения черновика подключитесь к интернету.' : 'Можно сохранить письмо в «Черновиках».', [
      {text: 'Закрыть без сохранения', style: 'destructive', onPress: onClose},
      {text: 'Продолжить писать', style: 'cancel'},
      ...(!offline ? [{text: 'Сохранить как черновик', onPress: () => void submit('save')}] : []),
    ]);
  };

  return (
    <Modal animationType="slide" presentationStyle="fullScreen" onRequestClose={dismiss}>
      <ModalSafeArea>
      <SafeAreaView style={[styles.screen, {backgroundColor: colors.background}]}>
        <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={[styles.header, {borderBottomColor: withOpacity(colors.text, 16)}]}>
            <MailButton label="Закрыть письмо" icon="close" iconOnly quiet disabled={!!working} onPress={dismiss}/>
            <Text accessibilityRole="header" style={[styles.title, {color: colors.text}]}>{title}</Text>
          </View>
          <View ref={inlineAd.viewportRef} collapsable={false} onLayout={inlineAd.onViewportLayout} style={styles.screen}>
          <ScrollView {...inlineAd.scrollProps} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            {reply ? (
              <View style={[styles.replyTarget, {backgroundColor: colors.surface, borderColor: withOpacity(colors.text, 20)}]}>
                <MailIcon name="reply-outline" color={colors.textUnderline}/>
                <View style={styles.replyLabels}>
                  <Text style={[styles.recipientName, {color: colors.text}]}>{reply.sender}</Text>
                  <Text style={{color: withOpacity(colors.text, 76)}}>{reply.subject}</Text>
                </View>
              </View>
            ) : <>
              {resolved && <Text style={{color: colors.text}}>{draft?.recipients.join(', ')}</Text>}
              <TextInput testID="mail-to" theme={theme} mode="outlined" label={resolved ? 'Добавить получателя' : 'Кому'} value={recipient} onChangeText={setRecipient}
                textColor={colors.text} autoCapitalize="none" autoCorrect={false} keyboardType="email-address"
                editable={!working} maxLength={254}/>
              {!offline && !!contacts.length && <MailButton label="Получатели из входящих" icon="account-multiple-outline" quiet
                endIcon={expanded ? 'chevron-up' : 'chevron-down'} expanded={expanded} disabled={!!working} onPress={() => {
                  Keyboard.dismiss();
                  setExpanded(value => !value);
                }}/>}
              {expanded && !offline && <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled"
                style={[styles.contacts, {backgroundColor: colors.surface, borderColor: withOpacity(colors.text, 20)}]}>
                {contacts.map(row => (
                  <Pressable key={row.id} accessibilityRole="button" accessibilityLabel={`${row.sender}, ${row.subject}`} onPress={() => void chooseRecipient(row.id)}
                    style={({pressed}) => [styles.contact, pressed && {backgroundColor: withOpacity(colors.textUnderline, 12)}]}>
                    <MailIcon name="account-circle-outline" color={colors.textUnderline}/>
                    <View style={styles.replyLabels}>
                      <Text numberOfLines={1} style={[styles.recipientName, {color: colors.text}]}>{row.sender}</Text>
                      <Text numberOfLines={1} style={{color: withOpacity(colors.text, 76)}}>{row.subject || 'Без темы'}</Text>
                    </View>
                  </Pressable>
                ))}
              </ScrollView>}
              {working === 'lookup' && <ActivityIndicator accessibilityLabel="Получаем адрес" color={colors.textUnderline}/>}
              <TextInput testID="mail-subject" theme={theme} mode="outlined" label="Тема" value={subject} onChangeText={setSubject}
                textColor={colors.text} editable={!working} maxLength={255}/>
            </>}
            <TextInput testID="mail-body" theme={theme} mode="outlined" label="Текст письма" value={text} onChangeText={setText}
              textColor={colors.text} editable={!working} multiline style={styles.message}/>
            <MailButton label="Прикрепить файлы" icon="paperclip" disabled={!!working || files.length + savedAttachments >= 10}
              onPress={() => void attachFiles()}/>
            {draft?.attachments.map((file, index) => <View key={index} style={styles.file}>
              <MailIcon name={fileIcon(file.name)} color={colors.textUnderline}/>
              <Text numberOfLines={2} style={[styles.replyLabels, {color: colors.text}]}>{file.name}</Text>
            </View>)}
            {files.map(file => <View key={file.id} style={styles.file}>
              <MailIcon name={fileIcon(file.name)} color={colors.textUnderline}/>
              <Text numberOfLines={2} style={[styles.replyLabels, {color: colors.text}]}>{file.name}</Text>
              <MailButton label={`Убрать вложение ${file.name}`} icon="close" quiet iconOnly disabled={!!working}
                onPress={() => removeFile(file.id)}/>
            </View>)}
            {!!error && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{color: colors.text}}>{error}</Text>}
            {offline ? <Text style={{color: colors.text}}>Подключитесь к интернету, чтобы отправить или сохранить письмо.</Text>
              : <View style={styles.actions}>
              <AnimatedActionButton title={working === 'send' ? 'Отправляем…' : 'Отправить'} icon="send-outline" visible={!working} singleLine
                disabled={!!working || !canSend} foregroundColor={accentForeground(colors.accent)}
                style={[styles.send, {flexBasis: 148 * actionScale}]}
                onPress={() => void submit('send')}/>
              <MailButton label={working === 'save' ? 'Сохраняем…' : 'Сохранить как черновик'} icon="file-document-edit-outline"
                quiet disabled={!!working || !canSave} style={[styles.save, {flexBasis: 172 * actionScale}]}
                onPress={() => void submit('save')}/>
            </View>}
            {inlineAd.banner}
          </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
      </ModalSafeArea>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1},
  header: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 5, borderBottomWidth: 1, gap: 8},
  title: {fontSize: 22, fontWeight: '700'},
  content: {width: '100%', maxWidth: 820, alignSelf: 'center', padding: 14, gap: 10},
  replyTarget: {flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderWidth: 1, borderRadius: 14},
  replyLabels: {flex: 1, gap: 3},
  recipientName: {fontSize: 15, fontWeight: '600'},
  contacts: {maxHeight: 224, borderWidth: 1, borderRadius: 14},
  contact: {flexDirection: 'row', alignItems: 'center', gap: 12, padding: 11, minHeight: 52},
  message: {minHeight: 150},
  file: {flexDirection: 'row', alignItems: 'center', gap: 8},
  actions: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  send: {flexGrow: 1, maxWidth: '100%', minHeight: 52},
  save: {flexGrow: 1, maxWidth: '100%'},
});
