import React from 'react';
import {ActivityIndicator, Alert, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {TextInput, useTheme} from 'react-native-paper';
import {SafeAreaProvider, SafeAreaView} from 'react-native-safe-area-context';
import {useMailSession} from '../../Mail/MailSession';
import {isMailAddress} from '../../Mail/OwaCompose';
import type {OutgoingFile} from '../../Mail/OwaDialogs';
import {withOpacity, type CustomTheme} from '../../Themes/Themes';
import AnimatedActionButton from '../CommonComponents/AnimatedActionButton';
import {accentForeground, MailButton, MailIcon, mailInputTheme} from './MailControls';

export type MailReply = {id: string; sender: string; subject: string};
const ModalSafeArea = Platform.OS === 'ios' ? SafeAreaProvider : React.Fragment;

const sendError = (error: unknown) => {
  switch ((error as {code?: string})?.code) {
    case 'MAIL_COMPOSE': return 'Не удалось подготовить письмо. Попробуйте ещё раз.';
    case 'MAIL_UPLOAD': return 'Не удалось прикрепить файлы. Сохранённое письмо можно проверить в «Черновиках».';
    case 'MAIL_RENEWED': return 'Сеанс почты восстановлен. Повторите отправку.';
    case 'MAIL_SEND_REJECTED': return 'Почта отклонила отправку. Проверьте адрес получателя.';
    case 'MAIL_HTTP_401': return 'Сеанс почты истёк. Войдите в почту снова.';
    default: return 'Не удалось подтвердить отправку. Проверьте папку «Отправленные» перед повтором.';
  }
};

export default function MailCompose({reply, onClose, onSent}: {reply?: MailReply; onClose: () => void; onSent: () => void}) {
  const {colors} = useTheme<CustomTheme>();
  const {firstInbox, resolveRecipient, sendMessage, pickOutgoingFiles, releaseOutgoingFile} = useMailSession();
  const [recipient, setRecipient] = React.useState('');
  const [subject, setSubject] = React.useState('');
  const [text, setText] = React.useState('');
  const [expanded, setExpanded] = React.useState(false);
  const [error, setError] = React.useState('');
  const [working, setWorking] = React.useState<'lookup' | 'send' | 'pick'>();
  const [files, setFiles] = React.useState<OutgoingFile[]>([]);
  const staged = React.useRef<OutgoingFile[]>([]);
  const mounted = React.useRef(false);
  const pending = React.useRef(false);
  const contacts = firstInbox?.messages.filter(row => row.sender) ?? [];
  const theme = mailInputTheme(colors);
  const title = reply ? 'Ответить' : 'Новое письмо';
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
      if (!mounted.current) {
        selected.forEach(file => releaseOutgoingFile(file.id));
        return;
      }
      staged.current = [...staged.current, ...selected];
      setFiles(staged.current);
    } catch {
      if (mounted.current) setError('Не удалось добавить файлы. Можно прикрепить до 10 файлов общим размером до 10 МБ.');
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

  const dismiss = () => {
    if (pending.current) return;
    if (text.trim() || subject.trim() || files.length) {
      Alert.alert('Закрыть письмо?', 'Содержимое письма будет удалено.', [
        {text: 'Продолжить писать', style: 'cancel'},
        {text: 'Закрыть', style: 'destructive', onPress: onClose},
      ]);
    } else onClose();
  };

  const chooseRecipient = async (id: string) => {
    if (pending.current) return;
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

  const canSend = (!!text.trim() || files.length > 0) && (reply !== undefined || isMailAddress(recipient.trim()));
  const submit = async () => {
    if (pending.current || !canSend) return;
    pending.current = true;
    setWorking('send');
    setError('');
    Keyboard.dismiss();
    try {
      const outgoing = reply ? {replyTo: reply.id, subject: reply.subject, text} : {recipient: recipient.trim(), subject, text};
      await sendMessage({...outgoing, ...(files.length > 0 && {files})});
      onSent();
    } catch (failure) {
      setError(sendError(failure));
    } finally {
      pending.current = false;
      setWorking(undefined);
    }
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
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            {reply ? (
              <View style={[styles.replyTarget, {backgroundColor: colors.surface, borderColor: withOpacity(colors.text, 20)}]}>
                <MailIcon name="reply-outline" color={colors.textUnderline}/>
                <View style={styles.replyLabels}>
                  <Text style={[styles.recipientName, {color: colors.text}]}>{reply.sender}</Text>
                  <Text style={{color: withOpacity(colors.text, 76)}}>{reply.subject}</Text>
                </View>
              </View>
            ) : <>
              <TextInput testID="mail-to" theme={theme} mode="outlined" label="Кому" value={recipient} onChangeText={setRecipient}
                textColor={colors.text} autoCapitalize="none" autoCorrect={false} keyboardType="email-address"
                editable={!working} maxLength={254}/>
              {!!contacts.length && <MailButton label="Получатели из входящих" icon="account-multiple-outline" quiet
                endIcon={expanded ? 'chevron-up' : 'chevron-down'} expanded={expanded} disabled={!!working} onPress={() => {
                  Keyboard.dismiss();
                  setExpanded(value => !value);
                }}/>}
              {expanded && <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled"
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
            <MailButton label="Прикрепить файлы" icon="paperclip" disabled={!!working || files.length >= 10}
              onPress={() => void attachFiles()}/>
            {files.map(file => <View key={file.id} style={styles.file}>
              <MailIcon name="file-outline" color={colors.textUnderline}/>
              <Text numberOfLines={2} style={[styles.replyLabels, {color: colors.text}]}>{file.name}</Text>
              <MailButton label={`Убрать вложение ${file.name}`} icon="close" quiet iconOnly disabled={!!working}
                onPress={() => removeFile(file.id)}/>
            </View>)}
            {!!error && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{color: colors.text}}>{error}</Text>}
            <AnimatedActionButton title={working === 'send' ? 'Отправляем…' : 'Отправить'} icon="send-outline" visible={!working}
              disabled={!!working || !canSend} foregroundColor={accentForeground(colors.accent)} style={styles.send}
              onPress={() => void submit()}/>
          </ScrollView>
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
  send: {flex: 0, minHeight: 52},
});
