import type { LegalDocument } from '@/messages/types'

const terms: LegalDocument = {
  title: 'Termos de Uso',
  intro:
    'Ao acessar ou utilizar o Lifedeck (“Plataforma”, “Serviço”), você declara ter lido, compreendido e concordado com estes Termos de Uso. Se não concordar com qualquer parte, não utilize o Serviço.',
  sections: [
    {
      title: '1. O Serviço',
      blocks: [
        {
          kind: 'p',
          text: 'O Lifedeck é um aplicativo de organização pessoal que permite criar listas e tarefas, organizar a rotina do dia a dia, compartilhar listas com outras pessoas, gerar listas com auxílio de inteligência artificial e acompanhar o próprio progresso.',
        },
        {
          kind: 'p',
          text: 'A Plataforma está em desenvolvimento contínuo. Funcionalidades, limites e condições de uso podem ser adicionados, alterados ou removidos ao longo do tempo.',
        },
        {
          kind: 'p',
          text: 'O Lifedeck oferece planos pagos opcionais (Pro e Premium). Os recursos pagos incluem a sincronização com o Google Agenda, lembretes e o assistente no WhatsApp. As condições que regem essas assinaturas estão descritas na seção 2.',
        },
      ],
    },
    {
      title: '2. Pagamentos e Assinaturas',
      blocks: [
        {
          kind: 'p',
          text: 'O Lifedeck oferece planos pagos opcionais (Pro e Premium), cobrados mensal ou anualmente. Os preços vigentes são exibidos no aplicativo antes de você confirmar a compra e podem incluir os tributos aplicáveis.',
        },
        {
          kind: 'p',
          text: 'As assinaturas são renovadas automaticamente ao fim de cada ciclo de cobrança, pelo mesmo período, até que você cancele. Os pagamentos são processados pelos nossos provedores de pagamento, Stripe (internacional) e Asaas (Brasil); não armazenamos o número do seu cartão.',
        },
        {
          kind: 'p',
          text: 'Você pode cancelar a qualquer momento em **Conta → Assinatura**. O cancelamento interrompe a próxima cobrança; seu acesso pago continua até o fim do período já pago e não é renovado depois disso.',
        },
        {
          kind: 'p',
          text: '**Direito de arrependimento (art. 49 do Código de Defesa do Consumidor):** se você é consumidor no Brasil, pode desistir da compra em até 7 dias contados da data de contratação e receber o reembolso integral daquela cobrança. Para exercer esse direito, entre em contato pelo e-mail {email}.',
        },
        {
          kind: 'p',
          text: 'Fora do prazo de arrependimento de 7 dias, as cobranças já realizadas não são reembolsáveis e o cancelamento não gera reembolso proporcional do período em curso. Se um pagamento de renovação falhar, os recursos pagos podem ser suspensos e a conta pode voltar ao plano gratuito.',
        },
        {
          kind: 'p',
          text: 'Podemos alterar preços ou recursos dos planos. Anunciaremos as alterações relevantes com antecedência, e elas passam a valer apenas a partir da próxima renovação; você pode cancelar antes disso caso não concorde.',
        },
      ],
    },
    {
      title: '3. Cadastro e Conta',
      blocks: [
        {
          kind: 'p',
          text: 'Você pode começar a usar o Serviço como convidado, sem criar uma conta. Para preservar suas listas entre dispositivos, você pode criar uma conta com e-mail e senha ou entrar com sua conta Google. Ao criar uma conta, você:',
        },
        {
          kind: 'list',
          items: [
            'Compromete-se a fornecer informações verdadeiras e mantê-las atualizadas;',
            'É responsável por manter a confidencialidade de suas credenciais de acesso;',
            'Assume responsabilidade pelas atividades realizadas na conta;',
            'Deve nos notificar em caso de suspeita de acesso não autorizado, pelo e-mail {email}.',
          ],
        },
      ],
    },
    {
      title: '4. Uso Aceitável',
      blocks: [
        {
          kind: 'p',
          text: 'Você concorda em utilizar a Plataforma exclusivamente para fins legítimos e em conformidade com a legislação brasileira aplicável. É expressamente vedado:',
        },
        {
          kind: 'list',
          items: [
            'Usar a Plataforma para fins ilegais, fraudulentos ou prejudiciais a terceiros;',
            'Acessar dados ou contas de outros usuários sem autorização;',
            'Transmitir vírus, malware ou qualquer código malicioso;',
            'Realizar engenharia reversa, descompilação ou desmontagem de qualquer parte da Plataforma;',
            'Utilizar bots, scripts automatizados ou raspagem de dados (scraping) sem autorização expressa, ou de forma que sobrecarregue a infraestrutura do Serviço.',
          ],
        },
      ],
    },
    {
      title: '5. Seu Conteúdo',
      blocks: [
        {
          kind: 'p',
          text: 'As listas, tarefas, notas e demais conteúdos que você cria continuam sendo seus. Você nos concede apenas a licença limitada e necessária para armazenar, processar e exibir esse conteúdo com o objetivo de operar o Serviço para você e para as pessoas com quem você compartilhar suas listas.',
        },
        {
          kind: 'p',
          text: 'Você é o único responsável pelo conteúdo que insere na Plataforma e por garantir que possui os direitos necessários sobre ele.',
        },
      ],
    },
    {
      title: '6. Geração com Inteligência Artificial',
      blocks: [
        {
          kind: 'p',
          text: 'O recurso de geração de listas com IA envia o texto que você fornece a um provedor de modelo de linguagem, com o único propósito de gerar um rascunho editável de lista. O resultado é uma sugestão automatizada e pode conter imprecisões ou omissões.',
        },
        {
          kind: 'p',
          text: 'O conteúdo gerado não constitui aconselhamento profissional, jurídico, médico ou financeiro. Revise sempre o rascunho antes de utilizá-lo.',
        },
        {
          kind: 'p',
          text: 'O Lifedeck também oferece um assistente de IA opcional pelo WhatsApp, capaz de ler e agir sobre suas tarefas, listas e agenda em seu nome. As mensagens que você envia ao assistente, incluindo áudios e imagens, são processadas por provedores de IA para gerar respostas. O uso de IA está sujeito a limites por plano.',
        },
      ],
    },
    {
      title: '7. Propriedade Intelectual',
      blocks: [
        {
          kind: 'p',
          text: 'Todo o conteúdo da Plataforma (incluindo código-fonte, design, logotipos, marcas, textos, funcionalidades e interfaces) é propriedade exclusiva do Lifedeck ou de seus licenciadores, protegido pela legislação de propriedade intelectual aplicável.',
        },
        {
          kind: 'p',
          text: 'Estes Termos não concedem a você qualquer direito de propriedade sobre os ativos intelectuais do Serviço. É vedado reproduzir, distribuir ou criar obras derivadas sem autorização prévia e expressa.',
        },
      ],
    },
    {
      title: '8. Dados e Privacidade',
      blocks: [
        {
          kind: 'p',
          text: 'O tratamento de seus dados pessoais é regido pela nossa [Política de Privacidade](/privacy), elaborada em conformidade com a Lei Geral de Proteção de Dados (LGPD, Lei nº 13.709/2018). Ao usar o Serviço, você declara ter lido e concordado com ela.',
        },
      ],
    },
    {
      title: '9. Disponibilidade do Serviço',
      blocks: [
        {
          kind: 'p',
          text: 'Empenhamos esforços razoáveis para manter o Serviço disponível, mas não garantimos disponibilidade ininterrupta. O Serviço pode ser suspenso temporariamente para manutenção, atualizações ou por razões técnicas, sem aviso prévio quando necessário.',
        },
        {
          kind: 'p',
          text: 'Por estar em desenvolvimento, funcionalidades podem mudar a qualquer momento.',
        },
      ],
    },
    {
      title: '10. Limitação de Responsabilidade',
      blocks: [
        {
          kind: 'p',
          text: 'Na máxima extensão permitida pela legislação aplicável, o Lifedeck não se responsabiliza por danos indiretos, incidentais, especiais, consequenciais ou punitivos decorrentes do uso ou da impossibilidade de uso do Serviço, incluindo, sem limitação, perda de dados ou interrupção de atividades.',
        },
      ],
    },
    {
      title: '11. Encerramento da Conta',
      blocks: [
        {
          kind: 'p',
          text: 'Você pode encerrar sua conta a qualquer momento diretamente na Plataforma, em **Conta → Excluir conta**, o que remove permanentemente sua conta e suas listas. Antes disso, você pode exportar uma cópia dos seus dados em **Conta → Exportar meus dados**.',
        },
        {
          kind: 'p',
          text: 'Reservamo-nos o direito de suspender ou encerrar contas que violem estes Termos, apresentem comportamento prejudicial à Plataforma ou a outros usuários, ou mediante determinação de autoridade competente.',
        },
      ],
    },
    {
      title: '12. Modificações dos Termos',
      blocks: [
        {
          kind: 'p',
          text: 'Podemos atualizar estes Termos periodicamente. Quando houver alterações relevantes, notificaremos os usuários por e-mail ou mediante aviso na Plataforma, com antecedência razoável. O uso continuado do Serviço após a publicação das alterações constituirá aceitação dos novos termos.',
        },
      ],
    },
    {
      title: '13. Legislação e Foro',
      blocks: [
        {
          kind: 'p',
          text: 'Estes Termos são regidos pelas leis da República Federativa do Brasil. Fica eleito o foro da comarca de São Paulo/SP para dirimir quaisquer controvérsias oriundas deste instrumento, salvo disposição legal em contrário.',
        },
      ],
    },
    {
      title: '14. Contato',
      blocks: [
        {
          kind: 'p',
          text: 'O Lifedeck é operado por **{company}**, inscrita no CNPJ sob o nº {cnpj}. Dúvidas, sugestões ou solicitações relacionadas a estes Termos devem ser encaminhadas para: {email}.',
        },
      ],
    },
  ],
}

const privacy: LegalDocument = {
  title: 'Política de Privacidade',
  intro:
    'Esta Política descreve como o Lifedeck coleta, utiliza, armazena e protege suas informações pessoais, em conformidade com a Lei Geral de Proteção de Dados (LGPD, Lei nº 13.709/2018) e demais normas aplicáveis.',
  sections: [
    {
      title: '1. Quem somos',
      blocks: [
        {
          kind: 'p',
          text: 'O Lifedeck é operado por **{company}**, inscrita no CNPJ sob o nº {cnpj}. Para os fins desta Política, atuamos como **controladores** dos dados pessoais tratados no Serviço, nos termos da LGPD.',
        },
        {
          kind: 'p',
          text: 'Encarregado (DPO) e canal de contato: {email}.',
        },
        {
          kind: 'p',
          text: 'Quando você publica uma página de agendamento, os dados que seus clientes informam para agendar com você (nome, e-mail, telefone, observação e os horários marcados) são tratados em seu nome. Para esses dados **você é o controlador** e o Lifedeck atua como **operador**, nos termos da LGPD: usamos esses dados apenas para operar seus agendamentos e enviar por e-mail as confirmações, os lembretes e as alterações, e os mantemos enquanto sua conta existir. Você responde às solicitações dos seus clientes sobre os dados deles, e nós ajudamos você a fazer isso. Excluir sua conta exclui junto seus clientes e agendamentos.',
        },
      ],
    },
    {
      title: '2. Dados que coletamos',
      blocks: [
        {
          kind: 'p',
          text: 'Coletamos as seguintes categorias de dados pessoais:',
        },
        {
          kind: 'list',
          items: [
            '**Dados de cadastro:** nome de exibição e, quando você cria uma conta, endereço de e-mail;',
            '**Dados de login com Google:** ao optar por entrar com o Google, recebemos seu e-mail, nome e o status de verificação do e-mail. Não acessamos sua senha do Google;',
            '**Conteúdo do usuário:** as listas, tarefas, notas e compartilhamentos que você cria na Plataforma;',
            '**Dados do WhatsApp:** seu número de telefone do WhatsApp e o conteúdo das mensagens que você envia ao assistente (texto, áudio, imagens), quando você vincula o WhatsApp;',
            '**Dados de agenda:** seus eventos de agenda e dados de conexão, quando você conecta o Google Agenda;',
            '**Dados de videochamada:** ao conectar o Zoom ou o Microsoft Teams, o id e o e-mail dessa conta, tokens de acesso criptografados e as reuniões que o Lifedeck cria para seus agendamentos confirmados (assunto, horário e link de acesso). Desconectar no Lifedeck, ou remover o app no Zoom, apaga os tokens na hora;',
            '**Dados de agendamento:** sua página de agendamento, serviços e horários, e os clientes e agendamentos que ela recebe (veja na seção 1 quem controla os dados dos clientes);',
            '**Dados de assinatura:** seu plano e o status de assinatura e pagamento (nunca armazenamos números de cartão);',
            '**Dados de uso:** registros de acesso, funcionalidades utilizadas e logs de atividade;',
            '**Dados técnicos:** endereço IP, tipo de navegador, sistema operacional e cookies de sessão.',
          ],
        },
        {
          kind: 'p',
          text: 'Não coletamos dados pessoais sensíveis (conforme definição da LGPD) nem dados de menores de 18 anos.',
        },
      ],
    },
    {
      title: '3. Finalidade do tratamento',
      blocks: [
        { kind: 'p', text: 'Utilizamos seus dados pessoais para:' },
        {
          kind: 'list',
          items: [
            'Prover, operar e melhorar continuamente o Serviço;',
            'Autenticação, controle de acesso e segurança de contas;',
            'Processar assinaturas e pagamentos dos planos pagos;',
            'Enviar comunicações essenciais do Serviço, como o código de verificação de e-mail, convites e notificações de listas;',
            'Cumprir obrigações legais e regulatórias;',
            'Prevenir fraudes e garantir a integridade da Plataforma.',
          ],
        },
      ],
    },
    {
      title: '4. Base legal (LGPD)',
      blocks: [
        {
          kind: 'p',
          text: 'O tratamento de dados pessoais está fundamentado nas seguintes bases legais previstas na LGPD:',
        },
        {
          kind: 'list',
          items: [
            '**Execução de contrato (art. 7º, V):** para prestar o Serviço e gerenciar assinaturas;',
            '**Legítimo interesse (art. 7º, IX):** para segurança, prevenção a fraudes e melhoria do Serviço;',
            '**Consentimento (art. 7º, I):** para tratamentos específicos, quando aplicável;',
            '**Cumprimento de obrigação legal (art. 7º, II):** quando exigido por lei ou autoridade competente.',
          ],
        },
      ],
    },
    {
      title: '5. Compartilhamento e subprocessadores',
      blocks: [
        {
          kind: 'p',
          text: 'Não vendemos, alugamos ou comercializamos seus dados pessoais. Para operar o Serviço, contamos com prestadores que atuam como operadores de dados, somente na medida indispensável e mediante obrigações contratuais de proteção de dados:',
        },
        {
          kind: 'list',
          items: [
            '**Vercel:** hospedagem da aplicação e infraestrutura web;',
            '**Neon:** banco de dados gerenciado onde seu conteúdo é armazenado;',
            '**Upstash:** limitação de requisições (rate limiting) e contexto de curta duração das conversas com o assistente;',
            '**Resend:** envio de e-mails transacionais (verificação, convites e notificações);',
            '**Google (OAuth):** login opcional com conta Google;',
            '**Google (Calendar API):** sincronização da agenda, quando você a habilita;',
            '**Zoom:** criação, alteração e exclusão das reuniões Zoom dos seus agendamentos, quando você conecta o Zoom;',
            '**Microsoft (Teams):** criação, alteração e exclusão das reuniões Teams dos seus agendamentos, quando você conecta o Teams;',
            '**Meta (WhatsApp Cloud API):** entrega das mensagens do assistente, quando você vincula o WhatsApp;',
            '**Provedores de IA (Google Gemini, via Vercel AI Gateway):** geração dos rascunhos de listas com IA e processamento das mensagens do assistente (texto, áudio, imagens);',
            '**Stripe e Asaas:** processamento dos pagamentos de assinatura;',
            '**Sentry:** monitoramento de erros para diagnóstico e estabilidade da Plataforma;',
            '**Autoridades públicas:** quando exigido por lei, decisão judicial ou solicitação de órgão competente.',
          ],
        },
        {
          kind: 'p',
          text: 'O uso e a transferência, pelo Lifedeck, de informações recebidas das APIs do Google seguem a Política de Dados do Usuário dos Serviços de API do Google, incluindo os requisitos de Uso Limitado. As informações obtidas do Google Agenda são usadas apenas para oferecer os recursos de sincronização de agenda que você habilitar, nunca são vendidas e nunca são usadas para publicidade ou para treinar modelos de IA generalizados.',
        },
      ],
    },
    {
      title: '6. Transferência internacional de dados',
      blocks: [
        {
          kind: 'p',
          text: 'Alguns dos prestadores listados acima tratam dados em servidores localizados fora do Brasil, inclusive nos Estados Unidos. Quando transferimos dados pessoais internacionalmente, o fazemos com as salvaguardas exigidas pela LGPD (art. 33), contando com prestadores que oferecem grau adequado de proteção de dados e garantias contratuais.',
        },
      ],
    },
    {
      title: '7. Geração com IA',
      blocks: [
        {
          kind: 'p',
          text: 'Ao usar a geração de listas com IA, o texto que você fornece é enviado ao provedor de modelo de linguagem exclusivamente para gerar a resposta da solicitação atual. O provedor contratado assegura, mediante acordo, que **não usa o conteúdo para treinar modelos**.',
        },
        {
          kind: 'p',
          text: 'Recomendamos não inserir dados pessoais sensíveis ou confidenciais nos campos de descrição utilizados pela geração com IA.',
        },
        {
          kind: 'p',
          text: 'Áudios e imagens enviados ao assistente no WhatsApp são transcritos ou analisados por provedores de IA apenas para atender à sua solicitação. O contexto da conversa é retido por pouco tempo para manter as respostas coerentes e pode ser excluído junto com sua conta.',
        },
      ],
    },
    {
      title: '8. Armazenamento e segurança',
      blocks: [
        {
          kind: 'p',
          text: 'Adotamos medidas técnicas e organizacionais adequadas para proteger suas informações, incluindo:',
        },
        {
          kind: 'list',
          items: [
            'Criptografia em trânsito (TLS);',
            'Senhas armazenadas com algoritmo de hashing forte (Argon2id), nunca em texto puro;',
            'Criptografia em repouso de credenciais sensíveis, como os tokens de acesso à agenda;',
            'Controle de acesso por papel e princípio do menor privilégio;',
            'Cabeçalhos de segurança e política de segurança de conteúdo (CSP).',
          ],
        },
        {
          kind: 'p',
          text: 'Nenhum método de transmissão ou armazenamento é 100% seguro. Empenhamos esforços contínuos para proteger seus dados, mas não podemos garantir segurança absoluta.',
        },
      ],
    },
    {
      title: '9. Seus direitos (LGPD)',
      blocks: [
        {
          kind: 'p',
          text: 'Na qualidade de titular de dados, você pode confirmar a existência de tratamento, acessar, corrigir, solicitar anonimização ou eliminação, revogar consentimento e solicitar a portabilidade dos seus dados.',
        },
        {
          kind: 'p',
          text: 'Para acesso e portabilidade, você pode gerar uma cópia completa diretamente em **Conta → Exportar meus dados** (formato JSON). Para eliminação, use **Conta → Excluir conta**, que remove permanentemente sua conta e listas.',
        },
        {
          kind: 'p',
          text: 'Para os demais direitos, ou caso o self-service não atenda, entre em contato pelo e-mail {email}. Responderemos no prazo legal.',
        },
      ],
    },
    {
      title: '10. Retenção de dados',
      blocks: [
        {
          kind: 'p',
          text: 'Mantemos seus dados pessoais enquanto sua conta estiver ativa ou pelo período necessário para cumprir as finalidades descritas nesta Política. Após o encerramento da conta, seus dados são eliminados, ressalvado o prazo mínimo eventualmente exigido pela legislação aplicável, como registros de cobrança mantidos para cumprir obrigações fiscais e contábeis.',
        },
      ],
    },
    {
      title: '11. Cookies',
      blocks: [
        {
          kind: 'p',
          text: 'Utilizamos exclusivamente cookies essenciais para autenticação, manutenção de sessão e funcionamento básico do Serviço. Não utilizamos cookies de rastreamento de terceiros para fins publicitários ou de perfilamento comportamental.',
        },
      ],
    },
    {
      title: '12. Menores de idade',
      blocks: [
        {
          kind: 'p',
          text: 'O Serviço é destinado a pessoas com idade igual ou superior a 18 anos. Não coletamos intencionalmente dados de menores. Caso identifiquemos que dados de um menor foram coletados inadvertidamente, tomaremos as medidas necessárias para eliminá-los.',
        },
      ],
    },
    {
      title: '13. Atualizações desta Política',
      blocks: [
        {
          kind: 'p',
          text: 'Podemos atualizar esta Política periodicamente para refletir mudanças em nossas práticas ou na legislação aplicável. Notificaremos sobre alterações relevantes por e-mail ou por aviso na Plataforma, e a data de “Última atualização” ao topo será revisada.',
        },
      ],
    },
    {
      title: '14. Contato / Encarregado (DPO)',
      blocks: [
        {
          kind: 'p',
          text: 'Para dúvidas, solicitações de titulares ou para exercer seus direitos previstos na LGPD, entre em contato: {email}.',
        },
        {
          kind: 'p',
          text: 'Você também tem o direito de peticionar perante a Autoridade Nacional de Proteção de Dados (ANPD), caso entenda que seus direitos não foram atendidos adequadamente.',
        },
      ],
    },
  ],
}

const deleteAccount: LegalDocument = {
  title: 'Excluir sua conta',
  intro:
    'Esta página explica como excluir sua conta do Lifedeck, app da GBS Tecnologia da Informação Ltda, e o que acontece com os seus dados. A exclusão é imediata e não pode ser desfeita.',
  sections: [
    {
      title: 'No app ou no site',
      blocks: [
        {
          kind: 'list',
          items: [
            'No app para iPhone ou Android: abra **Ajustes → Conta → Excluir conta** e confirme.',
            'No site: entre em lifedeck.com.br, abra **Ajustes → Conta → Excluir conta** e confirme.',
            'Antes, se quiser, baixe uma cópia em **Ajustes → Conta → Exportar meus dados**.',
          ],
        },
      ],
    },
    {
      title: 'Sem acesso à conta',
      blocks: [
        {
          kind: 'p',
          text: 'Escreva para {email} a partir do e-mail da conta pedindo a exclusão. Confirmamos que o pedido é seu e excluímos a conta, respondendo no prazo legal.',
        },
      ],
    },
    {
      title: 'O que é excluído',
      blocks: [
        {
          kind: 'list',
          items: [
            'Perfil, nome, e-mail, foto e preferências.',
            'Listas, tarefas, hábitos, tarefas recorrentes, eventos e conexões de agenda.',
            'Página de agendamento, serviços, clientes e agendamentos.',
            'Histórico de conversa com o assistente, números de WhatsApp vinculados, aparelhos de notificação e chaves de API.',
            'Assinatura: cancelamos a cobrança recorrente no provedor de pagamento antes de excluir a conta.',
          ],
        },
      ],
    },
    {
      title: 'O que fica',
      blocks: [
        {
          kind: 'list',
          items: [
            'Registros de cobrança exigidos pela legislação fiscal e contábil, pelo prazo legal.',
            'Listas de outras pessoas que você integrava continuam sendo delas; você deixa de fazer parte delas.',
          ],
        },
      ],
    },
  ],
}

export const ptLegal = { terms, privacy, deleteAccount }
