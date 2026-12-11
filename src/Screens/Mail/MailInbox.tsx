import React from 'react';
import {ActivityIndicator, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type FlatListProps} from 'react-native';
import RubleIcon from '@react-native-vector-icons/fontawesome/static';
import {useTheme} from 'react-native-paper';
import {YANDEX_STICKY_AD_PLACEMENTS} from '../../Ads/AdPlacements';
import StickyBannerSlot from '../../Ads/StickyBannerSlot';
import {useMailSession, type MailRowDetails} from '../../Mail/MailSession';
import {isDeletedFolder, isDraftsFolder, isInboxFolder, isJunkFolder, type MailFolder, type MailSummary} from '../../Mail/OwaReader';
import {isPayslipSender} from '../../Mail/PayslipMail';
import {isPrometheusSender, readPrometheusCredentials} from '../../Mail/PrometheusMail';
import {withOpacity, type CustomTheme} from '../../Themes/Themes';
import AnimatedActionButton from '../CommonComponents/AnimatedActionButton';
import {accentForeground, FileBadge, MailButton, MailIcon, type MailIconName} from './MailControls';

export type CredentialField = 'login' | 'password';

const folderIcon = (name: string): MailIconName => {
  if (isInboxFolder(name)) return 'inbox-arrow-down-outline';
  if (/отправ|sent/i.test(name)) return 'send-outline';
  if (isDeletedFolder(name)) return 'delete-outline';
  if (isDraftsFolder(name)) return 'file-document-edit-outline';
  if (isJunkFolder(name)) return 'email-alert-outline';
  return 'folder-outline';
};

const folderCounter = (folder?: MailFolder) => folder?.count === undefined ? undefined
  : {value: folder.count, unread: isInboxFolder(folder.name)};

const payoutNumber = new Intl.NumberFormat('ru-RU', {minimumFractionDigits: 2, maximumFractionDigits: 2});

export function PrometheusActions({credentials, copy, open, disabled, animate}: {
  credentials?: MailRowDetails['prometheus'];
  copy: (field: CredentialField) => void;
  open?: () => void;
  disabled?: boolean;
  animate: boolean;
}) {
  const {colors} = useTheme<CustomTheme>();
  const {fontScale} = useWindowDimensions();
  const copyButtonWidth = 136 * Math.max(1, fontScale);
  return (
    <View style={styles.quickActions}>
      <View style={styles.twoButtons}>
        <MailButton label="Копировать логин" icon="account-key-outline" style={[styles.copyButton, {flexBasis: copyButtonWidth}]}
          disabled={disabled || (credentials !== undefined && !credentials.login)} onPress={() => copy('login')}/>
        <MailButton label="Копировать пароль" icon="lock-outline" style={[styles.copyButton, {flexBasis: copyButtonWidth}]}
          disabled={disabled || (credentials !== undefined && !credentials.password)} onPress={() => copy('password')}/>
      </View>
      {open && <AnimatedActionButton title="Перейти в Прометей" icon="torch" visible={animate} disabled={disabled}
        foregroundColor={accentForeground(colors.accent)} style={styles.portal} onPress={open}/>}
    </View>
  );
}

function MailRow({row, details, disabled, animate, onOpen, onInspect, onCopy, onPrometheus}: {
  row: MailSummary;
  details?: MailRowDetails;
  disabled: boolean;
  animate: boolean;
  onOpen: () => void;
  onInspect: () => void;
  onCopy: (field: CredentialField) => void;
  onPrometheus?: () => void;
}) {
  const {colors} = useTheme<CustomTheme>();
  const prometheus = isPrometheusSender(row.sender) || !!details?.prometheus;
  const payslip = isPayslipSender(row.sender, row.subject);
  const sender = payslip ? 'Расчётные листки' : row.sender || 'Отправитель не указан';
  const subject = row.subject || 'Без темы';
  const description = [row.unread && 'Непрочитанное письмо', row.sender, subject].filter(Boolean).join(' · ');
  const accentInk = accentForeground(colors.accent);
  const attachments = details?.attachments ?? [];

  return (
    <View style={[styles.row, {backgroundColor: colors.surface, borderColor: withOpacity(colors.text, 16)},
      (row.unread || prometheus || payslip) && {borderLeftWidth: 3,
        borderLeftColor: payslip ? colors.accent : colors.textUnderline}]}>
      <Pressable accessibilityRole="button" accessibilityLabel={description} disabled={disabled}
        testID={prometheus ? 'mail-message-prometheus' : payslip ? 'mail-message-payslip' : 'mail-message'}
        onPress={onOpen} style={({pressed}) => [styles.rowContent, pressed && {opacity: 0.72}]}>
        <View style={[styles.avatar, {backgroundColor: withOpacity(payslip ? colors.accent : colors.textUnderline, 15)}]}>
          <MailIcon name={prometheus ? 'torch' : payslip ? 'receipt-text-outline' : row.unread ? 'email-outline' : 'email-open-outline'}
            color={colors.textUnderline}/>
        </View>
        <View style={styles.rowText}>
          <View style={styles.senderLine}>
            <Text numberOfLines={1} style={[styles.sender, {color: colors.text}, row.unread && styles.bold]}>{sender}</Text>
            {row.unread && <View style={[styles.unreadDot, {backgroundColor: colors.textUnderline}]}/>}
          </View>
          <Text numberOfLines={2} style={[styles.subject, {color: colors.text}, row.unread && styles.bold]}>{subject}</Text>
          {!!row.received && <Text style={{color: withOpacity(colors.text, 76), fontSize: 12}}>{row.received}</Text>}
        </View>
      </Pressable>
      {(attachments.length > 0 || row.hasAttachments) && (
        <View style={styles.fileBadges}>
          {attachments.map(({name}, index) => <FileBadge key={`${index}-${name}`} name={name}/>)}
          {!attachments.length && (details ? <FileBadge name="Вложения"/> :
            <MailButton label="Показать типы вложений" icon="paperclip" iconOnly quiet disabled={disabled} onPress={onInspect}/>)}
        </View>
      )}
      {prometheus && (onPrometheus || details?.prometheus) && <View style={styles.rowActions}><PrometheusActions credentials={details?.prometheus}
        copy={onCopy} open={onPrometheus} disabled={disabled} animate={animate}/></View>}
      {payslip && <View style={styles.rowActions}>
        {details?.payout !== undefined ? (
          <View accessible accessibilityLabel={`К выплате ${payoutNumber.format(details.payout / 100)} руб.`}
            testID="mail-payout" style={[styles.payout, {backgroundColor: colors.accent}]}>
            <Text style={[styles.payoutText, {color: accentInk}]}>{payoutNumber.format(details.payout / 100)}</Text>
            <RubleIcon name="rouble" color={accentInk} size={16} accessible={false}/>
          </View>
        ) : <MailButton label={details ? 'Открыть расчётный листок' : 'Показать сумму'}
          icon="currency-rub" disabled={disabled} onPress={details ? onOpen : onInspect}/>}
      </View>}
    </View>
  );
}

export default function MailInbox({active, opening, details, rememberDetails, openMessage, inspect, copy, openPrometheus, compose, logout, markAllRead}: {
  active: boolean;
  opening: boolean;
  details: ReadonlyMap<string, MailRowDetails>;
  rememberDetails: (id: string, value: MailRowDetails) => void;
  openMessage: (row: MailSummary) => void;
  inspect: (row: MailSummary) => void;
  copy: (row: MailSummary, field: CredentialField) => void;
  openPrometheus: () => void;
  compose: () => void;
  logout: () => void;
  markAllRead: () => void;
}) {
  const {colors} = useTheme<CustomTheme>();
  const {login, folders, folderId, messages, pagination, busy, offline, offlineMessages,
    enrichRow, selectFolder, selectPage, refresh} = useMailSession();
  const [foldersOpen, setFoldersOpen] = React.useState(false);
  const [visible, setVisible] = React.useState<ReadonlySet<string>>(() => new Set());
  const onViewableItemsChanged = React.useRef<NonNullable<FlatListProps<MailSummary>['onViewableItemsChanged']>>(({viewableItems}) =>
    setVisible(new Set(viewableItems.map(token => token.item.id)))).current;
  const viewabilityConfig = React.useRef({itemVisiblePercentThreshold: 25}).current;

  React.useEffect(() => {
    if (!active || busy || opening || offline) return;
    const remaining = messages.filter(row => visible.has(row.id) && !row.unread && !details.has(row.id)
      && (row.hasAttachments || isPrometheusSender(row.sender) || isPayslipSender(row.sender, row.subject)));
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const row = remaining.shift();
      if (cancelled || !row) return;
      timer = setTimeout(async () => {
        const result = await enrichRow(row).catch(() => undefined);
        if (cancelled) return;
        if (result) rememberDetails(row.id, result);
        else schedule();
      }, 400);
    };
    schedule();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [active, busy, details, enrichRow, messages, offline, opening, rememberDetails, visible]);
  React.useEffect(() => { if (offline) setFoldersOpen(false); }, [offline]);

  const disabled = busy || opening;
  const currentFolder = folders.find(folder => folderId ? folder.id === folderId : isInboxFolder(folder.name));
  const folderName = currentFolder?.name ?? 'Входящие';
  const page = pagination?.page ?? 1;
  const pages = pagination?.pages ?? [page];
  const pageCount = pages[pages.length - 1];
  const modalOpen = active && foldersOpen && !offline;
  const {width, fontScale} = useWindowDimensions();
  const toolbarScale = Math.max(1, fontScale);

  return (
    <View style={styles.inbox}>
      <View style={[styles.toolbar, {borderBottomColor: withOpacity(colors.text, 16)}]}>
        <View style={styles.account}>
          <MailIcon name="account-circle-outline" color={colors.textUnderline} size={18}/>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}
            style={[styles.accountName, {color: colors.text}]}>{login}</Text>
          {!offline && <MailButton label="Написать письмо" icon="email-plus-outline" iconOnly quiet disabled={disabled} onPress={compose}/>}
          <MailButton label="Выйти из почты" displayLabel={width < 340 * toolbarScale ? 'Выйти' : undefined}
            icon="logout" singleLine quiet disabled={disabled} onPress={logout}/>
        </View>
        {offline ? (
          <View style={styles.offlineNotice}>
            <MailIcon name="cloud-off-outline" color={colors.textUnderline} size={20}/>
            <Text style={[styles.offlineLabel, {color: colors.text}]}>Без интернета · Сохранённые письма</Text>
          </View>
        ) : <View style={styles.toolbarRow}>
          <MailButton label={folderName} icon={folderIcon(folderName)} endIcon="chevron-down" counter={folderCounter(currentFolder)} singleLine
            expanded={modalOpen} disabled={disabled || !folders.length} style={[styles.folder, {flexBasis: 180 * toolbarScale}]}
            onPress={() => setFoldersOpen(true)}/>
          {pages.length > 1 && <View style={[styles.pageControl, {backgroundColor: colors.surface}]}>
            <MailButton label="Предыдущая страница" icon="chevron-left" iconOnly quiet
              disabled={disabled || !pages.includes(page - 1)} onPress={() => void selectPage(page - 1)}/>
            <Text testID="mail-page" accessibilityLabel={`Страница ${page} из ${pageCount}`} numberOfLines={1}
              style={[styles.pageText, {color: colors.text}]}>{page} / {pageCount}</Text>
            <MailButton label="Следующая страница" icon="chevron-right" iconOnly quiet
              disabled={disabled || !pages.includes(page + 1)} onPress={() => void selectPage(page + 1)}/>
          </View>}
        </View>}
        {!offline && isInboxFolder(folderName) && (currentFolder?.count ?? 0) > 1 && (
          <MailButton label="Отметить все как прочитанные" icon="email-check-outline" quiet disabled={disabled}
            onPress={markAllRead}/>
        )}
      </View>
      <FlatList key={offline ? 'offline' : `${folderId ?? 'inbox'}:${page}`} data={messages} keyExtractor={row => row.id}
        style={styles.list} contentContainerStyle={styles.listContent} extraData={details}
        refreshing={busy} onRefresh={offline ? undefined : () => void refresh()}
        onViewableItemsChanged={onViewableItemsChanged} viewabilityConfig={viewabilityConfig}
        ListEmptyComponent={busy ? <ActivityIndicator color={colors.textUnderline} style={styles.empty}/> :
          <View style={styles.empty}>
            <MailIcon name="email-open-outline" color={colors.textUnderline} size={36}/>
            <Text style={[styles.emptyLabel, {color: colors.text}]}>
              {offline ? 'Нет сохранённых писем' : 'В этой папке нет писем'}
            </Text>
          </View>}
        renderItem={({item}) => {
          const cached = offline ? offlineMessages.get(item.id) : undefined;
          const rowDetails = cached ? {attachments: cached.attachments, payout: details.get(item.id)?.payout,
            prometheus: isPrometheusSender(item.sender) || isPrometheusSender(cached.sender)
              ? readPrometheusCredentials(cached.text) : undefined} : details.get(item.id);
          return <MailRow row={item} details={rowDetails} disabled={disabled}
            animate={active && visible.has(item.id)} onOpen={() => openMessage(item)} onInspect={() => inspect(item)}
            onCopy={field => copy(item, field)} onPrometheus={offline ? undefined : openPrometheus}/>;
        }}/>
      {active && !offline && <StickyBannerSlot placement={YANDEX_STICKY_AD_PLACEMENTS.mailInbox}/>}

      <Modal visible={modalOpen} transparent animationType="fade" onRequestClose={() => setFoldersOpen(false)}>
        <View style={styles.dialog}>
          <Pressable accessibilityLabel="Закрыть список папок" onPress={() => setFoldersOpen(false)}
            style={[StyleSheet.absoluteFill, {backgroundColor: '#00000066'}]}/>
          <View accessibilityViewIsModal style={[styles.folderMenu, {backgroundColor: colors.surface}]}>
            <Text accessibilityRole="header" style={[styles.menuHeading, {color: colors.text}]}>Папки</Text>
            <ScrollView contentContainerStyle={styles.folderOptions}>
              {folders.map(folder => {
                const selected = folderId ? folder.id === folderId : isInboxFolder(folder.name);
                return <MailButton key={folder.id} label={folder.name} icon={folderIcon(folder.name)} selected={selected} counter={folderCounter(folder)}
                  disabled={!folder.path} endIcon={selected ? 'check' : 'chevron-right'} onPress={() => {
                    setFoldersOpen(false);
                    if (!selected) void selectFolder(folder.id);
                  }}/>;
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  inbox: {flex: 1},
  toolbar: {width: '100%', maxWidth: 820, alignSelf: 'center', paddingHorizontal: 14, paddingBottom: 10, borderBottomWidth: 1},
  account: {flexDirection: 'row', alignItems: 'center', gap: 7},
  accountName: {flex: 1, fontSize: 14, fontWeight: '600'},
  offlineNotice: {flexDirection: 'row', alignItems: 'center', gap: 7},
  offlineLabel: {flexShrink: 1},
  toolbarRow: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8},
  folder: {flexGrow: 1, maxWidth: '100%'},
  pageControl: {flexDirection: 'row', alignItems: 'center', marginLeft: 'auto', borderRadius: 15},
  pageText: {fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums']},
  list: {flex: 1, width: '100%', maxWidth: 820, alignSelf: 'center'},
  listContent: {padding: 12, paddingBottom: 20, gap: 8},
  row: {borderRadius: 18, borderWidth: 1, overflow: 'hidden'},
  rowContent: {flexDirection: 'row', alignItems: 'flex-start', padding: 12, gap: 11},
  avatar: {width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center'},
  rowText: {flex: 1, gap: 4},
  senderLine: {flexDirection: 'row', alignItems: 'center', gap: 7},
  sender: {fontSize: 15, fontWeight: '600', flexShrink: 1},
  subject: {fontSize: 15},
  bold: {fontWeight: '700'},
  unreadDot: {width: 7, height: 7, borderRadius: 4},
  fileBadges: {flexDirection: 'row', flexWrap: 'wrap', gap: 5, paddingHorizontal: 12, paddingBottom: 10},
  rowActions: {paddingHorizontal: 12, paddingBottom: 12},
  quickActions: {gap: 8},
  twoButtons: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  copyButton: {flexGrow: 1, maxWidth: '100%'},
  portal: {flex: 0, minHeight: 52},
  payout: {alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 7,
    paddingVertical: 6, paddingHorizontal: 11, borderRadius: 12},
  payoutText: {fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums']},
  empty: {alignItems: 'center', gap: 12, paddingVertical: 44},
  emptyLabel: {fontSize: 16, textAlign: 'center', maxWidth: 420},
  dialog: {flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24},
  folderMenu: {width: '100%', maxWidth: 440, maxHeight: '75%', padding: 16, borderRadius: 24, elevation: 8},
  menuHeading: {paddingHorizontal: 4, paddingBottom: 12, fontWeight: '700', fontSize: 21},
  folderOptions: {gap: 7},
});
