/**
 * Mensagens de erro que chegam do servidor. Regra: a tela só mostra frases escritas por nós.
 * Qualquer outra (do banco, do login, da internet) vira uma frase simples, sem detalhes técnicos.
 */

/** Marca o erro que veio do servidor sem um código conhecido. */
export const SERVER_ERROR_CODE = 'servidor';

export const OFFLINE_RE = /fetch|network|abort|timed? ?out|load failed/i;
export const OFFLINE_MESSAGE = 'Sem conexão com o servidor. Confira a internet.';

/** Códigos usados pelos avisos das nossas funções do banco ("raise exception"). */
const OUR_CODES = new Set(['P0001', '42501', '23514', '23P01']);
/** Com os mesmos códigos, o banco também cria mensagens próprias, sempre em inglês. */
const DB_TEXT_RE = /violates|permission denied|must be owner|conflicting key|relation "|function /i;

/** Frase para mostrar, ou null quando a mensagem é desconhecida e não deve aparecer na tela. */
export function serverMessage(m: string, code?: string): string | null {
  if (/Invalid login credentials/i.test(m)) return 'E-mail ou senha incorretos.';
  if (/Email not confirmed/i.test(m)) return 'Confirme seu e-mail pelo link que enviamos e tente de novo.';
  if (/already registered|already been registered/i.test(m)) return 'Já existe uma conta com este e-mail. Use “Entrar”.';
  if (/different from the old password/i.test(m)) return 'A nova senha precisa ser diferente da atual.';
  if (/expired|invalid.*(token|otp)|token.*invalid/i.test(m)) return 'Código inválido ou vencido. Peça um novo.';
  if (/email rate limit|over_email_send_rate_limit/i.test(m)) return 'O limite de e-mails por hora do servidor acabou. Espere uma hora ou peça para o administrador ligar um envio de e-mail próprio (SMTP).';
  if (/rate limit|too many|security purposes/i.test(m)) return 'Muitas tentativas seguidas. Espere um minuto e tente de novo.';
  if (/not authorized|error sending .*email/i.test(m)) return 'O servidor não conseguiu mandar o e-mail para este endereço. Peça para o administrador ligar um envio de e-mail próprio (SMTP) no Supabase.';
  if (/Password should be|weak/i.test(m)) return 'Senha fraca. Use pelo menos 8 caracteres, misturando letras e números.';
  if (OFFLINE_RE.test(m)) return OFFLINE_MESSAGE;
  if (/row-level security|permission denied/i.test(m)) return 'Você não tem permissão para fazer isto, ou o plano do salão venceu.';
  if (/duplicate key/i.test(m)) return 'Isto já está cadastrado.';
  if (/foreign key/i.test(m)) return 'Um dos dados usados aqui não existe mais. Confira e tente de novo.';
  if (/violates check constraint|invalid input|value too long/i.test(m)) return 'Algum valor preenchido não é aceito. Confira e tente de novo.';
  if (/JWT|session.*(missing|not found)/i.test(m)) return 'Seu login venceu. Saia e entre de novo.';
  return code && OUR_CODES.has(code) && !DB_TEXT_RE.test(m) ? m : null;
}
