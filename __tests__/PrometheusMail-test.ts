import {parseMessage} from '../src/Mail/OwaReader';
import {isPrometheusSender, readPrometheusCredentials} from '../src/Mail/PrometheusMail';

it.each([
  'СДО Прометей',
  '  Сдо\u00a0Прометей  ',
  'От: «СДО Прометей» <fixture@example.invalid>',
])('recognizes the Prometheus display name in the sender field (%s)', sender => {
  expect(isPrometheusSender(sender)).toBe(true);
});

it.each(['', undefined, 'Прометей', 'Копия от СДО Прометей', 'СДО Прометей (пересланное)'])(
  'keeps other senders unclassified (%s)', sender => {
    expect(isPrometheusSender(sender)).toBe(false);
  },
);

it('extracts fields from OWA Light text with inline markup, NBSP and entities', () => {
  const message = parseMessage(
    '<div class="rwRRO">СДО Прометей</div><div class="bdy">' +
    '<p>Ваши данные для входа в систему:<br>' +
    'Логин: <span>FixtureUser-26</span><br>' +
    'Пароль:&nbsp;<span>FiX&amp;TURE&lt;42&gt;!</span><br>' +
    'Вход в систему: <a href="https://example.invalid">по ссылке</a></p></div>',
  );
  expect(isPrometheusSender(message.sender)).toBe(true);
  expect(readPrometheusCredentials(message.text)).toEqual({login: 'FixtureUser-26', password: 'FiX&TURE<42>!'});
});

it('handles line breaks and optional fields without substituting a later quoted value', () => {
  expect(readPrometheusCredentials('Логин:\r\n FixtureUser\r\nПароль:\r\n fIX#1\nЛогин: other')).toEqual({
    login: 'FixtureUser', password: 'fIX#1',
  });
  expect(readPrometheusCredentials('Пароль:\nЛогин: FixtureUser')).toEqual({login: 'FixtureUser'});
  expect(readPrometheusCredentials('Напоминание о тесте')).toEqual({});
});
