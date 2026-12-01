const FIELD_LABEL = /^(логин|пароль)\s*[:：]\s*(.*)$/iu;

export function isPrometheusSender(sender: string | undefined): boolean {
  const name = sender?.trim()
    .replace(/^от\s*:\s*/iu, '')
    .replace(/\s*(?:<[^<>]+>|\([^()\s]+@[^()\s]+\))$/u, '')
    .replace(/^["«](.*)["»]$/u, '$1')
    .trim()
    .replace(/\s+/gu, ' ')
    .toLowerCase();
  return name === 'сдо прометей';
}

type Credentials = {login?: string; password?: string};

export function readPrometheusCredentials(text: string): Credentials {
  const credentials: Credentials = {};
  const lines = text.split(/\r\n?|\n|\u2028|\u2029/u);
  for (let index = 0; index < lines.length; index++) {
    const field = FIELD_LABEL.exec(lines[index]!.trim());
    if (!field) continue;

    const key = field[1]!.toLowerCase() === 'логин' ? 'login' : 'password';
    const continuation = lines[index + 1]?.trim() ?? '';
    const value = field[2]!.trim()
      || (/^\S+$/u.test(continuation) && !FIELD_LABEL.test(continuation) ? continuation : '');
    if (value) credentials[key] ??= value;
  }
  return credentials;
}
