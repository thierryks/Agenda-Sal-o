// Termos de Uso e Política de Privacidade da Agenda Mágica (LGPD, Lei 13.709/2018).
//
// Ao mudar qualquer texto que altere direitos ou deveres, troque a versão (data AAAA-MM-DD).
// Quem já aceitou a versão anterior vê a tela de aceite de novo no próximo acesso.

export const TERMS_VERSION = '2026-12-25';
export const PRIVACY_VERSION = '2026-12-25';

/** Quem responde pelo app (vem do painel do administrador). Campos vazios usam textos genéricos. */
export interface LegalInfo {
  legalName: string;
  legalDocument: string;
  privacyEmail: string;
  sellerWhatsapp: string;
}

export const EMPTY_LEGAL_INFO: LegalInfo = { legalName: '', legalDocument: '', privacyEmail: '', sellerWhatsapp: '' };

export interface LegalSection {
  title: string;
  /** Parágrafos. Os que começam com "• " aparecem como itens de lista. */
  body: string[];
}

export interface LegalDoc {
  title: string;
  version: string;
  intro: string[];
  sections: LegalSection[];
}

/** Data da versão por extenso: 18 de dezembro de 2026. */
export function versionLabel(v: string): string {
  const months = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const [y, m, d] = v.split('-').map(Number);
  if (!y || !m || !d) return v;
  return `${d} de ${months[m - 1]} de ${y}`;
}

function formatWhatsapp(digits: string): string {
  const d = digits.replace(/\D/g, '');
  const local = d.startsWith('55') && d.length >= 12 ? d.slice(2) : d;
  if (local.length === 11) return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
  if (local.length === 10) return `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
  return d;
}

function who(info: LegalInfo) {
  const name = info.legalName.trim() || 'Agenda Mágica';
  const id = info.legalDocument.trim();
  const controller = id ? `${name}, inscrito(a) sob o CPF/CNPJ nº ${id}` : name;
  const channels: string[] = [];
  if (info.privacyEmail.trim()) channels.push(`e-mail ${info.privacyEmail.trim()}`);
  if (info.sellerWhatsapp.trim()) channels.push(`WhatsApp ${formatWhatsapp(info.sellerWhatsapp)}`);
  const contact = channels.length ? channels.join(' ou ') : 'os canais de atendimento informados dentro do app';
  return { name, controller, contact };
}

/** Termos de Uso: o contrato entre quem usa o app e quem o fornece. */
export function termsOfUse(info: LegalInfo): LegalDoc {
  const { controller, contact } = who(info);
  return {
    title: 'Termos de Uso',
    version: TERMS_VERSION,
    intro: [
      `Estes Termos de Uso regulam o uso do aplicativo Agenda Mágica (site, aplicativo para celular e painel), fornecido por ${controller} ("nós").`,
      'Ao criar a conta e marcar a caixa de aceite, você declara que leu, entendeu e concorda com estes Termos e com a Política de Privacidade. Se não concordar, não use o app.',
    ],
    sections: [
      {
        title: '1. O que é o app',
        body: [
          'A Agenda Mágica é uma ferramenta para salões de beleza, estúdios e profissionais autônomos organizarem agenda, clientes, serviços, equipe, financeiro, lembretes por WhatsApp e agendamento pelo link.',
          'O app é uma ferramenta de gestão. Não prestamos os serviços de beleza, não intermediamos pagamentos entre o salão e as clientes e não respondemos pelo atendimento feito pelo salão.',
        ],
      },
      {
        title: '2. Quem pode usar',
        body: [
          '• Pessoas maiores de 18 anos, com capacidade para assinar contratos.',
          '• A dona ou o dono do salão ("Titular da conta"), que contrata o plano, e as pessoas da equipe que ela convidar ("Profissionais").',
          'Você é responsável pelas informações que coloca no cadastro e por mantê-las corretas.',
        ],
      },
      {
        title: '3. Conta, senha e segurança',
        body: [
          'O acesso é feito com e-mail e senha pessoais. Não compartilhe sua senha: cada pessoa da equipe deve ter o próprio acesso.',
          'Você é responsável pelo que for feito com a sua conta. Se perceber uso indevido, troque a senha e fale com a gente imediatamente.',
          'A Titular da conta decide o que cada Profissional vê e faz (agenda própria ou da equipe, financeiro) e pode remover acessos a qualquer momento.',
        ],
      },
      {
        title: '4. Planos, teste grátis e pagamento',
        body: [
          'O uso depende de um plano ativo (individual ou equipe, com número de acessos) ou de um período de teste grátis, quando oferecido.',
          'O pagamento pode ser feito pelo app, na página do Mercado Pago (Pix ou cartão), quando essa opção aparecer, ou diretamente com a gente pelos meios informados no app. Pelo app, o plano é liberado depois que o Mercado Pago confirma o pagamento. Por fora, enviamos um código de ativação que libera o plano pelo prazo contratado.',
          'Assinatura mensal no cartão: renova sozinha todo mês, pelo valor mostrado na contratação, até você cancelar em Configurações › Plano. Ao cancelar, não há novas cobranças e o acesso continua até o fim do período já pago. O Pix e os planos de 3 meses, 6 meses e 1 ano são pagamentos únicos e não renovam sozinhos.',
          'Ao trocar de plano, os dias que ainda faltam são convertidos para o plano novo na proporção dos preços mensais. Se um pagamento for devolvido ou contestado, o tempo que ele liberou é retirado.',
          'Faltando poucos dias para vencer, o app avisa. Vencido o prazo, o acesso fica bloqueado até a renovação, mas os dados continuam guardados pelo prazo previsto na Política de Privacidade.',
          'Os preços podem mudar. Mudanças de preço e fim de descontos não afetam o período já pago.',
          'Direito de arrependimento: contratações feitas pela internet podem ser canceladas em até 7 dias a partir do pagamento, com devolução integral do valor, conforme o art. 49 do Código de Defesa do Consumidor, quando aplicável.',
        ],
      },
      {
        title: '5. Dados das clientes do salão',
        body: [
          'O salão cadastra no app dados das próprias clientes (nome, telefone, histórico de atendimentos, observações e, se quiser, alergias e cuidados). Em relação a esses dados, o salão é o CONTROLADOR e nós somos OPERADORES (arts. 5º, VI e VII, e 39 da LGPD): tratamos esses dados apenas para fazer o app funcionar, seguindo as instruções do salão.',
          'Por isso, o salão se compromete a:',
          '• coletar só os dados necessários para o atendimento e ter uma base legal para isso (por exemplo, execução do serviço contratado pela cliente ou consentimento);',
          '• informar às clientes que usa a Agenda Mágica para guardar os dados e como elas podem exercer seus direitos;',
          '• tratar com cuidado especial dados de saúde, como alergias (dado pessoal sensível, art. 11 da LGPD), registrando-os só quando necessário para a segurança da cliente no atendimento e, de preferência, com o consentimento dela;',
          '• responder aos pedidos das clientes (acesso, correção, exclusão), usando as ferramentas do app ou pedindo ajuda para a gente;',
          '• não cadastrar dados de crianças e adolescentes sem o consentimento de um dos pais ou responsável (art. 14 da LGPD);',
          '• usar o WhatsApp e o link de agendamento de acordo com a lei, sem enviar mensagens abusivas ou não desejadas.',
        ],
      },
      {
        title: '6. Uso permitido',
        body: [
          'É proibido usar o app para:',
          '• qualquer finalidade ilegal ou que viole direitos de terceiros;',
          '• cadastrar dados de pessoas sem uma base legal ou que não sejam clientes reais do salão;',
          '• tentar acessar dados de outros salões, burlar limites do plano, explorar falhas ou sobrecarregar o sistema;',
          '• copiar, revender ou fazer engenharia reversa do app.',
          'Se identificarmos uso proibido, podemos suspender o acesso, avisando o motivo sempre que possível.',
        ],
      },
      {
        title: '7. Disponibilidade e suporte',
        body: [
          'Trabalhamos para manter o app disponível e seguro, mas ele pode ficar fora do ar por manutenção, falhas de internet ou de fornecedores (como hospedagem e banco de dados). Quando possível, avisaremos manutenções programadas.',
          'O app recebe melhorias com frequência. Funções podem mudar ou ser substituídas, mantendo o essencial do que foi contratado.',
          `Suporte: ${contact}.`,
        ],
      },
      {
        title: '8. Responsabilidades',
        body: [
          'Respondemos pelos danos que causarmos por descumprir estes Termos ou a lei, nos limites do Código de Defesa do Consumidor e do Código Civil.',
          'Não respondemos por: atendimentos, preços e cobranças feitos pelo salão às clientes; informações incorretas cadastradas pelo usuário; uso indevido da senha por culpa do usuário; e falhas de serviços de terceiros que o salão escolheu usar, como o WhatsApp.',
          'Recomendamos que o salão confira a agenda com frequência e confirme os horários com as clientes.',
        ],
      },
      {
        title: '9. Propriedade intelectual',
        body: [
          'O app, a marca Agenda Mágica, o código e o design são nossos. Você recebe uma licença pessoal, intransferível e não exclusiva para usar o app enquanto tiver um plano ativo.',
          'Os dados que você cadastra são seus (e das suas clientes). Você pode exportá-los e pedir a exclusão a qualquer momento, como explicado na Política de Privacidade.',
        ],
      },
      {
        title: '10. Encerramento',
        body: [
          'Você pode parar de usar o app e pedir o encerramento da conta quando quiser, pelos nossos canais ou em Configurações › Privacidade e termos.',
          'Podemos encerrar a conta em caso de uso proibido ou falta de pagamento prolongada, avisando com antecedência sempre que possível.',
          'Depois do encerramento, os dados são excluídos ou anonimizados nos prazos da Política de Privacidade, salvo o que a lei obrigar a guardar.',
        ],
      },
      {
        title: '11. Mudanças nestes Termos',
        body: [
          'Podemos atualizar estes Termos. Quando a mudança for relevante, você verá um aviso no app e precisará aceitar a nova versão para continuar usando. A data da versão fica no topo deste documento.',
        ],
      },
      {
        title: '12. Lei e foro',
        body: [
          'Estes Termos seguem as leis do Brasil, em especial o Código de Defesa do Consumidor, o Marco Civil da Internet (Lei 12.965/2014) e a LGPD (Lei 13.709/2018).',
          'Fica eleito o foro do domicílio do usuário consumidor para resolver qualquer questão. Antes disso, fale com a gente: a maioria dos problemas se resolve rápido por conversa.',
        ],
      },
    ],
  };
}

/** Política de Privacidade: como tratamos os dados pessoais (LGPD). */
export function privacyPolicy(info: LegalInfo): LegalDoc {
  const { name, controller, contact } = who(info);
  return {
    title: 'Política de Privacidade',
    version: PRIVACY_VERSION,
    intro: [
      `Esta Política explica, de forma simples, como ${controller} ("nós") coleta, usa, guarda e protege dados pessoais no aplicativo Agenda Mágica, de acordo com a Lei Geral de Proteção de Dados Pessoais (LGPD, Lei 13.709/2018).`,
    ],
    sections: [
      {
        title: '1. Quem é responsável pelos dados',
        body: [
          `• Dados das contas (donas de salão, profissionais e administradores): ${name} é o CONTROLADOR, ou seja, decide como esses dados são tratados.`,
          '• Dados das clientes dos salões (cadastradas pelo salão ou que marcam horário pelo link): o SALÃO é o controlador e nós somos OPERADORES, tratando esses dados só para fazer o app funcionar, conforme as instruções do salão. Pedidos sobre esses dados devem ser feitos primeiro ao salão; se você nos procurar, encaminharemos ao salão e ajudaremos no atendimento.',
          `Encarregado pelo tratamento de dados (canal de privacidade): ${contact}.`,
        ],
      },
      {
        title: '2. Quais dados tratamos',
        body: [
          'Da conta de quem usa o app:',
          '• nome, e-mail e senha (a senha é guardada criptografada; nem nós conseguimos vê-la);',
          '• nome, logo, cores e configurações do salão; chave Pix e textos de mensagens, se cadastrados;',
          '• plano, códigos de ativação, pagamentos do plano (valor, data, forma, situação e número no Mercado Pago) e validade;',
          '• registros de aceite destes documentos (versão, data e hora, tipo de aparelho e navegador);',
          '• registros técnicos de acesso (data, hora e endereço IP), que o Marco Civil da Internet nos obriga a guardar.',
          'Das clientes dos salões (cadastrados pelo salão):',
          '• nome, telefone (WhatsApp), data de nascimento, observações, histórico de agendamentos, serviços, valores e pagamentos;',
          '• alergias e cuidados especiais, quando o salão decide registrar. Esses são dados sensíveis de saúde e têm acesso restrito dentro do app.',
          'De quem marca pelo link de agendamento: nome, WhatsApp, recado opcional e o horário escolhido.',
          'Não coletamos localização, contatos do celular, fotos (além do logo que o salão escolhe) nem dados de cartão.',
        ],
      },
      {
        title: '3. Para que usamos e com qual base legal',
        body: [
          '• Criar e manter a conta, fazer login, mostrar a agenda e as demais funções: execução do contrato (art. 7º, V).',
          '• Liberar planos, controlar validade e enviar avisos de vencimento: execução do contrato (art. 7º, V).',
          '• Enviar e-mails de confirmação de conta, recuperação de senha e convites da equipe: execução do contrato (art. 7º, V).',
          '• Guardar registros de acesso por 6 meses: cumprimento de obrigação legal (art. 7º, II, e art. 15 do Marco Civil da Internet).',
          '• Guardar o registro do seu aceite: cumprimento de obrigação legal e exercício regular de direitos (art. 7º, II e VI).',
          '• Proteger o app contra fraudes e abusos (por exemplo, limites no link de agendamento): legítimo interesse (art. 7º, IX), sempre respeitando seus direitos.',
          '• Dados das clientes dos salões: tratados por ordem do salão, que é quem define a base legal (normalmente execução do serviço e, para dados de saúde, consentimento da cliente ou proteção da sua segurança no atendimento, art. 11).',
          'Não vendemos dados, não usamos para publicidade e não fazemos perfil de comportamento.',
        ],
      },
      {
        title: '4. Com quem compartilhamos',
        body: [
          'Só com quem é necessário para o app funcionar, sob contrato e com obrigação de proteger os dados:',
          '• Supabase (banco de dados, login e arquivos) e Render (hospedagem do site);',
          '• o provedor de e-mail usado para mandar confirmações, senhas e convites;',
          '• Mercado Pago, só quando você paga o plano pelo app: recebe o e-mail informado, o plano e o valor. Os dados do cartão ou do Pix são digitados na página dele e seguem a política de privacidade dele; nós não vemos nem guardamos esses dados;',
          '• Groq (inteligência artificial), só quando você usa a IA: recebe a pergunta escrita no chat de suporte ou as informações do post para sugerir a legenda. Não enviamos os cadastros das clientes, a agenda nem o financeiro. Não escreva dados pessoais de clientes nesses campos;',
          '• autoridades públicas, quando a lei ou uma ordem judicial exigir.',
          'As mensagens de WhatsApp são abertas pelo próprio usuário no aplicativo WhatsApp do celular. O app não envia essas mensagens por conta própria e não tem acesso às conversas.',
          'Dentro do salão, cada profissional vê só o que a dona liberou nas permissões.',
        ],
      },
      {
        title: '5. Transferência internacional',
        body: [
          'Alguns fornecedores, como os de hospedagem, banco de dados e inteligência artificial, podem guardar dados em servidores fora do Brasil. Nesses casos, a transferência segue o art. 33 da LGPD e as regras da ANPD, com fornecedores que adotam cláusulas contratuais e garantias de proteção compatíveis com a lei brasileira.',
        ],
      },
      {
        title: '6. Por quanto tempo guardamos',
        body: [
          '• Dados da conta e do salão: enquanto a conta estiver ativa.',
          '• Plano vencido: os dados ficam guardados por até 12 meses para você poder renovar sem perder nada. Depois disso, são excluídos ou anonimizados, salvo pedido seu para excluir antes.',
          '• Pedido de exclusão da conta: excluímos em até 15 dias, salvo o que a lei obrigar a guardar.',
          '• Registros de acesso: 6 meses (Marco Civil da Internet).',
          '• Registros de aceite e dados de pagamento do plano: até 5 anos após o fim do contrato, para defesa em eventual processo e obrigações fiscais.',
          '• Cópias de segurança do banco são sobrescritas automaticamente em poucos dias.',
          'Os dados das clientes do salão seguem as instruções do salão. Quando o salão exclui uma cliente ou a conta, os dados saem do app.',
        ],
      },
      {
        title: '7. Seus direitos (art. 18 da LGPD)',
        body: [
          'Você pode, a qualquer momento e de graça:',
          '• confirmar se tratamos seus dados e acessar esses dados;',
          '• corrigir dados incompletos, errados ou desatualizados (a maior parte você mesmo corrige no app);',
          '• pedir anonimização, bloqueio ou exclusão de dados desnecessários ou tratados em desacordo com a lei;',
          '• pedir a portabilidade dos dados (a dona do salão pode baixar uma cópia dos dados em Configurações › Privacidade e termos);',
          '• pedir a exclusão dos dados tratados com base no consentimento e revogar o consentimento;',
          '• saber com quem compartilhamos seus dados;',
          '• pedir revisão de decisões tomadas só por meios automáticos (o app não toma decisões desse tipo sobre pessoas);',
          '• reclamar à Autoridade Nacional de Proteção de Dados (ANPD), pelo site gov.br/anpd.',
          `Para exercer seus direitos, use ${contact}, ou o botão "Pedir exclusão / exercer direitos" em Configurações › Privacidade e termos. Responderemos em até 15 dias. Podemos pedir uma confirmação de identidade para proteger você.`,
          'Se você é cliente de um salão, peça primeiro ao próprio salão. Se preferir, fale com a gente que encaminhamos o pedido.',
        ],
      },
      {
        title: '8. Segurança',
        body: [
          'Adotamos medidas técnicas e administrativas para proteger os dados (art. 46 da LGPD), entre elas:',
          '• conexão criptografada (HTTPS) em todo o app;',
          '• senhas guardadas com criptografia;',
          '• separação dos dados de cada salão no banco, com regras de acesso que impedem um salão de ver os dados de outro;',
          '• permissões por pessoa dentro do salão e acesso restrito a dados de saúde;',
          '• limites contra abuso no link de agendamento;',
          '• acesso administrativo restrito a quem precisa.',
          'Nenhum sistema é 100% seguro. Se houver um incidente de segurança que possa causar risco ou dano relevante, avisaremos as pessoas afetadas e a ANPD no prazo e na forma da regulamentação (art. 48 da LGPD e Resolução CD/ANPD nº 15/2024).',
        ],
      },
      {
        title: '9. Armazenamento no aparelho e cookies',
        body: [
          'O app guarda no celular ou no navegador apenas o necessário para funcionar: a sessão de login, uma cópia dos dados para abrir rápido e as preferências de aparência.',
          'Não usamos cookies de publicidade nem ferramentas de rastreamento de terceiros. Ao sair da conta, a sessão é apagada do aparelho.',
        ],
      },
      {
        title: '10. Crianças e adolescentes',
        body: [
          'O app é destinado a maiores de 18 anos. Se o salão atender menores de idade, deve cadastrar só o necessário, com o consentimento de um dos pais ou responsável, no melhor interesse da criança ou adolescente (art. 14 da LGPD).',
        ],
      },
      {
        title: '11. Mudanças nesta Política',
        body: [
          'Podemos atualizar esta Política para refletir melhorias no app ou mudanças na lei. Quando a mudança for relevante, você verá um aviso no próximo acesso e precisará aceitar a nova versão. A data da versão fica no topo do documento.',
        ],
      },
      {
        title: '12. Fale com a gente',
        body: [`Dúvidas, pedidos ou reclamações sobre privacidade: ${contact}.`],
      },
    ],
  };
}

/** Aviso curto da página pública de agendamento (a cliente do salão não tem conta). */
export function bookingPrivacyNotice(storeName: string): string {
  return `Ao enviar, você concorda que ${storeName || 'o salão'} use seu nome e WhatsApp para marcar e confirmar este horário e falar com você sobre o atendimento. O salão é o responsável por esses dados e usa a Agenda Mágica para guardá-los.`;
}
