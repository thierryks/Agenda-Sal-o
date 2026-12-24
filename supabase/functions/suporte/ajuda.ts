// Base de ajuda do app. Fonte única: a tela "Ajuda e suporte" responde daqui sem gastar IA,
// e a função "suporte" manda para a IA só os assuntos parecidos com a pergunta.
// Ao mudar uma tela do app, confira aqui se o passo a passo continua certo.
// Este arquivo roda no app e no servidor: não importe nada nele.

export interface HelpTopic {
  id: string;
  /** Pergunta curta, usada nos botões. */
  question: string;
  steps: string[];
  /** Tela que resolve o assunto. */
  href?: string;
  screen?: string;
  /** Só a dona do salão consegue fazer. */
  ownerOnly?: boolean;
  /**
   * Quando a resposta pronta serve: basta um dos grupos ter todos os começos de palavra
   * na pergunta (sem acento). Seja específico: na dúvida, é melhor a IA responder.
   */
  match: string[][];
}

export const HELP_TOPICS: HelpTopic[] = [
  {
    id: 'agendar',
    question: 'Marcar um horário',
    steps: ['Abra a Agenda e toque em Novo agendamento.', 'Escolha a cliente, o serviço, a data e o horário livre.', 'Toque em Salvar agendamento.'],
    href: '/agendamento/novo',
    screen: 'Novo agendamento',
    match: [['marc', 'horario'], ['marc', 'cliente'], ['marc', 'atendimento'], ['novo', 'agendamento'], ['fazer', 'agendamento'], ['criar', 'agendamento'], ['agendar']],
  },
  {
    id: 'remarcar',
    question: 'Remarcar um horário',
    steps: ['Na Agenda, toque no horário e escolha Marcar como remarcado. O horário antigo fica livre.', 'Depois toque em Novo agendamento e marque a nova data.'],
    href: '/agenda',
    screen: 'Agenda',
    match: [['remarc'], ['reagend'], ['mud', 'data'], ['troc', 'data'], ['mud', 'horario', 'cliente'], ['troc', 'horario', 'cliente']],
  },
  {
    id: 'cancelar-horario',
    question: 'Cancelar um horário ou marcar falta',
    steps: ['Na Agenda, toque no horário da cliente.', 'Escolha Cliente cancelou, Studio cancelou ou Marcar falta.', 'O horário fica livre na agenda. Essa mudança não pode ser desfeita. Se a cliente já pagou o sinal, ele continua no Financeiro quando ela falta ou cancela.'],
    href: '/agenda',
    screen: 'Agenda',
    match: [['cancel', 'horario'], ['cancel', 'agendamento'], ['cancel', 'atendimento'], ['desmarc'], ['cliente', 'falt'], ['marc', 'falta'], ['nao', 'compareceu']],
  },
  {
    id: 'concluir',
    question: 'Concluir e registrar pagamento',
    steps: ['Na Agenda, toque no horário da cliente.', 'Toque em Iniciar atendimento e depois em Concluir atendimento.', 'Confira o valor recebido, escolha a forma de pagamento e confirme. O valor entra no Financeiro.', 'Concluiu sem querer? Abra o horário e toque em Desfazer conclusão.'],
    href: '/agenda',
    screen: 'Agenda',
    match: [['conclu'], ['finaliz', 'atendimento'], ['registr', 'pagamento'], ['cliente', 'pagou'], ['forma', 'pagamento']],
  },
  {
    id: 'sinal',
    question: 'Pedir sinal',
    steps: ['Na Agenda, toque no horário e em Pedir sinal, e informe o valor.', 'Use a mensagem Pedir o sinal para mandar pelo WhatsApp com a sua chave Pix.', 'Quando a cliente pagar, abra o horário e toque em Sinal recebido.', 'A chave Pix fica em Configurações › Mensagens de WhatsApp.'],
    href: '/agenda',
    screen: 'Agenda',
    match: [['pedir', 'sinal'], ['cobr', 'sinal'], ['receb', 'sinal'], ['sinal', 'pago'], ['funciona', 'sinal']],
  },
  {
    id: 'horario-fixo',
    question: 'Bloquear meu almoço',
    steps: ['Abra Mais e toque em Bloquear horário.', 'Toque em Novo horário fixo.', 'Dê um nome, escolha os dias e o horário, e salve. Ele se repete toda semana, e você pode desligar quando quiser.'],
    href: '/bloqueios',
    screen: 'Bloquear horário',
    match: [['almoco'], ['almoco', 'bloque', 'horario'], ['almoco', 'marc', 'horario'], ['horario', 'fixo'], ['bloque', 'todo'], ['bloque', 'semana']],
  },
  {
    id: 'bloquear',
    question: 'Bloquear um dia ou horário',
    steps: ['Abra Mais, toque em Bloquear horário e depois em Bloquear novo horário.', 'Escolha a data e o horário, ou ligue Dia inteiro.', 'Diga para quem vale e o motivo, e toque em Bloquear horário. Para liberar, use a lixeira ao lado do bloqueio.'],
    href: '/bloqueios',
    screen: 'Bloquear horário',
    match: [['bloque', 'horario'], ['bloque', 'dia'], ['bloque', 'agenda'], ['fechar', 'agenda'], ['folga'], ['ferias'], ['feriado']],
  },
  {
    id: 'expediente',
    question: 'Mudar o horário de funcionamento',
    steps: ['Abra Configurações › Agenda.', 'Escolha a hora de abrir, a de fechar e os dias de atendimento. O fuso horário do salão fica na mesma tela.', 'Toque em Salvar regras da agenda.'],
    href: '/configuracoes/agenda',
    screen: 'Horário do studio',
    ownerOnly: true,
    match: [['horario', 'funcionamento'], ['horario', 'abr'], ['horario', 'fech'], ['dias', 'atendimento'], ['expediente'], ['trabalh', 'domingo'], ['trabalh', 'sabado'], ['atend', 'domingo'], ['atend', 'sabado']],
  },
  {
    id: 'cliente',
    question: 'Cadastrar uma cliente',
    steps: ['Abra Clientes e toque em Nova cliente.', 'Preencha o nome e o telefone. Alergias e observações são opcionais.', 'Salve. Para mudar depois, abra a cliente e toque em Editar.'],
    href: '/cliente/novo',
    screen: 'Nova cliente',
    match: [['cadastr', 'cliente'], ['nova', 'cliente'], ['adicion', 'cliente'], ['edit', 'cliente']],
  },
  {
    id: 'apagar-cliente',
    question: 'Desativar ou apagar uma cliente',
    steps: ['Abra Clientes e toque na cliente.', 'Desativar tira a cliente dos novos agendamentos e mantém o histórico.', 'Se ela pediu para apagar os dados, a dona abre a aba Observações da cliente e toca em Apagar dados da cliente. Isso não tem volta.'],
    href: '/clientes',
    screen: 'Clientes',
    match: [['apag', 'cliente'], ['exclu', 'cliente'], ['remov', 'cliente'], ['desativ', 'cliente'], ['delet', 'cliente']],
  },
  {
    id: 'servico',
    question: 'Cadastrar serviço ou mudar preço',
    steps: ['Abra Serviços e toque em Novo serviço, ou toque num serviço para mudar.', 'Preencha o preço, a duração e o tempo de preparo.', 'Salve. Para parar de oferecer, desligue Serviço ativo.'],
    href: '/servicos',
    screen: 'Serviços',
    ownerOnly: true,
    match: [['cadastr', 'servico'], ['novo', 'servico'], ['adicion', 'servico'], ['mud', 'preco'], ['alter', 'preco'], ['troc', 'preco'], ['apag', 'servico'], ['exclu', 'servico'], ['edit', 'servico'], ['duracao', 'servico']],
  },
  {
    id: 'link',
    question: 'Clientes marcarem pelo link',
    steps: ['Abra Configurações › Agendamento pelo link e ligue Clientes marcam pelo link.', 'Toque em Enviar link pelo WhatsApp, ou toque no link para copiar.', 'O horário marcado cai na sua agenda. Na mesma tela você escolhe se ele já entra confirmado.'],
    href: '/configuracoes/agendamento-online',
    screen: 'Agendamento pelo link',
    ownerOnly: true,
    match: [['link', 'agend'], ['link', 'marc'], ['link', 'cliente'], ['link', 'cliente', 'marc'], ['link', 'cliente', 'agend'], ['agendamento', 'online'], ['cliente', 'marc', 'sozinha']],
  },
  {
    id: 'lembretes',
    question: 'Mandar lembretes',
    steps: ['Abra Mais › Lembretes no WhatsApp e escolha Amanhã ou Hoje.', 'Toque em Enviar em cada cliente. O WhatsApp abre com o texto pronto.', 'Confira e envie. O app não manda mensagens sozinho.'],
    href: '/lembretes',
    screen: 'Lembretes no WhatsApp',
    match: [['lembrete'], ['lembrar', 'cliente'], ['mensagem', 'automatic']],
  },
  {
    id: 'posts',
    question: 'Criar post para o Instagram',
    steps: ['Abra Mais › Posts para Instagram, escolha o que quer divulgar e toque em Criar post.', 'Escolha o modelo, feed ou story, a foto e os textos, e toque em Continuar.', 'Revise a legenda e toque em Compartilhar no Instagram ou Baixar imagem. O app não publica sozinho.'],
    href: '/posts',
    screen: 'Posts para Instagram',
    ownerOnly: true,
    match: [['post'], ['legenda'], ['story'], ['stories'], ['criar', 'post'], ['divulg', 'instagram']],
  },
  {
    id: 'mensagens',
    question: 'Mudar textos e chave Pix',
    steps: ['Abra Configurações › Mensagens de WhatsApp.', 'Mude os textos e a sua chave Pix.', 'Toque em Salvar mensagens.'],
    href: '/configuracoes/mensagens',
    screen: 'Mensagens de WhatsApp',
    ownerOnly: true,
    match: [['chave', 'pix'], ['mud', 'mensage'], ['edit', 'mensage'], ['texto', 'mensage'], ['texto', 'lembrete']],
  },
  {
    id: 'equipe',
    question: 'Convidar a equipe',
    steps: ['Abra Configurações › Acessos e permissões e preencha Convidar pessoa com o e-mail dela.', 'Escolha o que ela vê na agenda, no financeiro e nas clientes, e toque em Criar convite.', 'Avise a pessoa: ela cria a conta no app com esse mesmo e-mail e já entra no salão.', 'Se não houver vaga no plano, aumente o número de pessoas em Configurações › Plano.'],
    href: '/configuracoes/acessos',
    screen: 'Acessos e permissões',
    ownerOnly: true,
    match: [['convid'], ['login', 'equipe'], ['login', 'funcionaria'], ['acesso', 'equipe'], ['acesso', 'funcionaria'], ['adicion', 'equipe'], ['adicion', 'funcionaria']],
  },
  {
    id: 'profissional',
    question: 'Cadastrar uma profissional',
    steps: ['Abra Configurações › Equipe e escolha Tenho equipe.', 'Toque em Adicionar e preencha o nome, o que ela faz e a cor na agenda.', 'Isso coloca a pessoa na agenda. Para ela ter login, crie um convite em Acessos e permissões.'],
    href: '/configuracoes/equipe',
    screen: 'Equipe',
    ownerOnly: true,
    match: [['cadastr', 'profissional'], ['adicion', 'profissional'], ['nova', 'profissional'], ['cadastr', 'funcionaria']],
  },
  {
    id: 'permissoes',
    question: 'Escolher o que a equipe vê',
    steps: ['Abra Configurações › Acessos e permissões.', 'Em cada pessoa, escolha o que ela vê na Agenda, no Financeiro e em Clientes. A mudança vale na hora.', 'Em Clientes, o padrão é ela ver só quem atende ou cadastrou.', 'Para tirar o acesso, toque no ícone ao lado do nome.'],
    href: '/configuracoes/acessos',
    screen: 'Acessos e permissões',
    ownerOnly: true,
    match: [['permiss'], ['equipe', 've'], ['equipe', 'ver'], ['funcionaria', 've'], ['funcionaria', 'ver'], ['esconder', 'financeiro'], ['tirar', 'acesso']],
  },
  {
    id: 'aparencia',
    question: 'Trocar logo e cores',
    steps: ['O logo e o nome ficam em Configurações › Perfil e loja.', 'As cores, o modo escuro e o tamanho do texto ficam em Configurações › Aparência.'],
    href: '/configuracoes/aparencia',
    screen: 'Aparência',
    ownerOnly: true,
    match: [['mud', 'cor'], ['mud', 'cores'], ['troc', 'cor'], ['troc', 'cores'], ['modo', 'escuro'], ['tamanho', 'texto'], ['tamanho', 'letra'], ['aparencia']],
  },
  {
    id: 'loja',
    question: 'Mudar logo ou nome do salão',
    steps: ['Abra Configurações › Perfil e loja.', 'Escolha o logo ou mude o nome da loja.', 'Toque em Salvar perfil e loja.'],
    href: '/configuracoes/perfil',
    screen: 'Perfil e loja',
    ownerOnly: true,
    match: [['logo'], ['logotipo'], ['nome', 'salao'], ['nome', 'loja'], ['nome', 'studio']],
  },
  {
    id: 'despesa',
    question: 'Lançar uma despesa',
    steps: ['Abra Mais › Financeiro e toque em Nova despesa.', 'Preencha a descrição, o valor, a categoria e a data.', 'Salve. Ela já desconta do saldo do período. Só lança despesa quem vê o financeiro do salão todo.'],
    href: '/financeiro',
    screen: 'Financeiro',
    match: [['despesa'], ['lanc', 'gasto'], ['registr', 'gasto'], ['lanc', 'conta']],
  },
  {
    id: 'financeiro',
    question: 'Ver quanto eu recebi',
    steps: ['Abra Mais › Financeiro para ver entradas, despesas e saldo do período.', 'Em Recebido entram os atendimentos concluídos e os sinais, no dia em que foram pagos.', 'Mais › Relatórios mostra os serviços mais feitos, faltas e cancelamentos.'],
    href: '/financeiro',
    screen: 'Financeiro',
    match: [['quanto', 'receb'], ['quanto', 'ganh'], ['quanto', 'fatur'], ['ver', 'faturamento'], ['ver', 'relatorio']],
  },
  {
    id: 'plano',
    question: 'Renovar meu plano',
    steps: ['Abra Configurações › Plano.', 'Se aparecer o pagamento pelo app, escolha o período (1 mês, 3 meses, 6 meses ou 1 ano) e o plano, e pague com Pix ou cartão. O plano abre sozinho depois da confirmação.', 'Se você combinou o pagamento com o suporte, digite ali o código de 8 letras e números que recebeu e toque em Ativar código.'],
    href: '/configuracoes/plano',
    screen: 'Plano',
    ownerOnly: true,
    match: [['renov'], ['assinar'], ['ativ', 'codigo'], ['digit', 'codigo'], ['aument', 'vaga'], ['quando', 'plano', 'venc'], ['mud', 'plano']],
  },
  {
    id: 'senha',
    question: 'Trocar minha senha',
    steps: ['Abra Configurações › Conta e segurança.', 'Digite a senha atual e a nova, com pelo menos 8 caracteres.', 'Se esqueceu a senha, saia da conta e toque em Esqueci minha senha na tela de entrada.'],
    href: '/configuracoes/seguranca',
    screen: 'Conta e segurança',
    match: [['senha'], ['sair', 'aparelhos']],
  },
  {
    id: 'aparelhos',
    question: 'Usar em mais de um aparelho',
    steps: ['Abra o app no outro celular ou no computador e entre com o mesmo e-mail e senha. Os dados são os mesmos e se atualizam sozinhos em até 1 minuto.', 'Se algo não apareceu ainda, abra Mais e toque em Atualizar dados do servidor.', 'Para outra pessoa usar, crie um convite em vez de dividir a senha.'],
    href: '/mais',
    screen: 'Mais',
    match: [['dois', 'celular'], ['outro', 'celular'], ['dois', 'aparelho'], ['outro', 'aparelho'], ['no', 'computador'], ['pelo', 'computador'], ['atualiz', 'dados']],
  },
  {
    id: 'dados',
    question: 'Baixar meus dados',
    steps: ['Abra Configurações › Privacidade e termos.', 'Toque em Baixar meus dados para guardar uma cópia.', 'Na mesma tela dá para pedir a exclusão da conta.'],
    href: '/configuracoes/privacidade',
    screen: 'Privacidade e termos',
    match: [['baixar', 'dados'], ['export', 'dados'], ['backup'], ['exclu', 'conta'], ['apag', 'conta'], ['lgpd']],
  },
];

/** Botões da abertura do chat. */
export const HELP_SUGGESTIONS = ['agendar', 'horario-fixo', 'link', 'equipe', 'aparencia', 'plano'];

/** Assuntos que só uma pessoa resolve: vão direto para o WhatsApp, sem gastar IA. */
const HUMAN: string[][] = [
  ['paguei'], ['comprovante'], ['reembolso'], ['estorno'], ['cancel', 'plano'], ['cancel', 'assinatura'],
  ['codigo', 'nao', 'cheg'], ['codigo', 'nao', 'receb'], ['codigo', 'nao', 'funciona'], ['codigo', 'invalido'],
  ['fal', 'suporte'], ['fal', 'atendente'], ['fal', 'pessoa'], ['fal', 'humano'], ['fal', 'alguem'], ['atendente'],
];

/** Relato de defeito: o passo a passo pronto não ajuda, melhor a IA ou o suporte. */
const PROBLEM: string[][] = [['erro'], ['bug'], ['trav'], ['sumiu'], ['sumiram'], ['nao', 'funciona'], ['nao', 'aparec'], ['nao', 'abre'], ['nao', 'salva'], ['nao', 'carreg'], ['nao', 'chega'], ['nao', 'chegou']];

const STOP = new Set(['a', 'o', 'as', 'os', 'de', 'do', 'da', 'dos', 'das', 'e', 'em', 'no', 'na', 'um', 'uma', 'para', 'pra', 'por', 'com', 'que', 'como', 'eu', 'meu', 'minha', 'faco', 'quero', 'posso', 'app', 'se', 'ou', 'mais']);

function words(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** Começos curtos (até 3 letras) precisam ser a palavra inteira: "ver" não vale para "vermelho". */
function has(list: string[], stem: string): boolean {
  return list.some((w) => (stem.length <= 3 && stem !== 'mud' && stem !== 'abr' && stem !== 'fal' ? w === stem : w.startsWith(stem)));
}
const hits = (list: string[], groups: string[][]) => groups.filter((g) => g.every((s) => has(list, s)));

export type LocalAnswer = { kind: 'topic'; topic: HelpTopic } | { kind: 'human' } | { kind: 'ai' };

/** Tenta responder sem IA. Só devolve um assunto quando ele é o único que encaixa bem. */
export function answerLocally(question: string): LocalAnswer {
  const w = words(question);
  if (hits(w, HUMAN).length) return { kind: 'human' };
  if (w.length > 16 || hits(w, PROBLEM).length) return { kind: 'ai' };
  const found = HELP_TOPICS.map((topic) => ({ topic, size: Math.max(0, ...hits(w, topic.match).map((g) => g.length)) }))
    .filter((x) => x.size > 0)
    .sort((a, b) => b.size - a.size);
  if (!found.length || (found[1] && found[1].size === found[0]!.size)) return { kind: 'ai' };
  return { kind: 'topic', topic: found[0]!.topic };
}

/** Os assuntos mais parecidos com o texto, para a IA receber pouco contexto e gastar menos. */
export function relatedTopics(text: string, max = 4): HelpTopic[] {
  const w = words(text).filter((x) => !STOP.has(x) && x.length > 2);
  return HELP_TOPICS.map((topic, i) => {
    const body = words(`${topic.question} ${topic.screen ?? ''} ${topic.steps.join(' ')}`);
    const inText = w.filter((x) => body.some((b) => b.slice(0, 5) === x.slice(0, 5))).length;
    const stems = new Set(topic.match.flat().filter((s) => has(w, s))).size;
    return { topic, i, score: hits(w, topic.match).length * 4 + stems * 2 + inText };
  })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, max)
    .map((x) => x.topic);
}

export const topicById = (id: string | null | undefined) => HELP_TOPICS.find((t) => t.id === id);
