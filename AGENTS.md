# Ikariam Tracker

## Objetivo

Cria uma ferramenta privada para acompanhar as minhas contas de Ikariam no Chrome e no Firefox. Quero saber quando acedi a cada conta, como evoluiu a pontuação e quando foi feita a última sincronização. Os registos devem sobreviver à mudança de navegador ou computador.

Usa português europeu na interface, na documentação e nas respostas. Usa inglês nos identificadores do código. Apresenta datas e números em pt-PT e usa Europe/Lisbon por predefinição. Guarda os instantes em UTC.

## Primeira entrega

Começa por inspecionar o repositório, as instruções locais e os comandos existentes. Preserva as alterações do utilizador. Se o projeto estiver vazio, cria a estrutura mínima abaixo. Quando te for pedido para iniciar o projeto, implementa um percurso completo e testável em ambiente local.

1. Cria o esquema D1 e os tipos partilhados. Prepara duas contas fictícias com o mesmo nome em servidores diferentes.
2. Implementa a API privada para registar observações e consultar o histórico.
3. Cria uma extensão de recolha passiva das contas configuradas. Não disponibilizes registo ou edição manual de observações no popup nem através das mensagens internas. Os testes podem usar observações fictícias na API.
4. Apresenta no painel a última observação, o último início de sessão confirmado, a pontuação mais recente e a evolução por conta.
5. Demonstra o percurso desde a extensão até ao painel com D1 local. Documenta a instalação e os testes no README.md.

A primeira versão deve funcionar sem abrir o jogo. Usa páginas fictícias para testar a leitura passiva. Adia cidades, tropas, recursos, alertas e previsões até o histórico estar fiável.

## Recolha e limites

- A recolha automática passiva é um objetivo do projeto. Consulta as regras aplicáveis e regista em docs/ a data, as fontes consultadas e os limites técnicos. Não é necessário contactar o suporte nem obter uma autorização prévia por escrito. Testa os seletores em dados fictícios ou excertos sanitizados antes de os usar na conta real.
- Limita a leitura aos dados das minhas próprias contas já apresentados na página. Ativa-a por opção do utilizador e apenas nos domínios necessários. Permite suspendê-la.
- Nunca automatizes autenticações, cliques, navegação, atualizações de página ou ações de jogo. Não faças pedidos adicionais aos servidores do Ikariam.
- Não recolhas palavras-passe, cookies, tokens do jogo, mensagens privadas, HTML integral ou URLs com parâmetros de sessão. Envia apenas campos expressamente definidos no contrato.
- Se o contexto da conta for ambíguo, interrompe a recolha e apresenta uma indicação clara. Não inventes seletores nem associes dados à última conta usada por omissão.

## Estrutura e ferramentas

Num repositório novo, usa npm workspaces e TypeScript em modo estrito. Mantém o ficheiro de bloqueio de dependências no repositório. Adapta estas escolhas se o projeto já tiver convenções equivalentes.

| Diretório | Responsabilidade |
| --- | --- |
| apps/extension | WebExtensions, Manifest V3, leitura passiva, fila local e comunicação com a API |
| apps/api | Cloudflare Worker com Hono, autenticação, validação e acesso à D1 pelo binding DB |
| apps/api/migrations | Migrações SQL numeradas e versionadas |
| apps/dashboard | React e Vite, lista de contas e histórico |
| packages/shared | Contratos, validação em tempo de execução e formatação partilhada |
| tests/fixtures | Dados e páginas fictícias sem informação pessoal |

Gera pacotes distintos para Chrome e Firefox a partir do mesmo código. Isola as diferenças de manifesto e de execução em segundo plano. Mantém o Cloudflare Worker separado do código de segundo plano da extensão. A extensão e o painel comunicam exclusivamente com a API.

## Modelo de dados

- accounts contém id, community, server_id, player_id e display_name. Usa uma restrição de unicidade sobre community, server_id e player_id. Guarda os identificadores externos como texto. Uma mudança de nome mantém o histórico.
- observations contém event_id, account_id, kind, source, observed_at e received_at. Usa event_id como identificador único gerado uma vez na origem. O servidor atribui received_at. Distingue a origem manual da leitura passiva.
- scores contém uma linha por observação com pontuação, ligada por event_id. Inclui total, generals, scientists e rank. Admite valores em falta. Zero é um valor válido para pontos. A posição começa em 1.
- Usa chaves estrangeiras e um índice por conta e data de observação. Guarda a observação e os respetivos pontos numa operação atómica. Usa consultas parametrizadas e pagina o histórico.

### O que conta como acesso

- Usa login_confirmed apenas quando o utilizador confirmar que iniciou sessão ou existir evidência explícita e autorizada desse acontecimento. Uma página já autenticada gera apenas account_seen. Um registo histórico de pontos pode ser score_only.
- Calcula o último acesso a partir de login_confirmed e account_seen. Calcula o último início de sessão apenas a partir de login_confirmed. Se não existir, mostra «Desconhecido». Nunca deduzas a hora de saída do fecho de um separador.
- Ordena por observed_at. Um envio atrasado não pode fazer recuar o último acesso. Mostra separadamente a hora da última sincronização bem-sucedida.
- Para cada métrica, apresenta o valor conhecido mais recente e a respetiva data. Para a evolução em 24 horas, compara a última medição com a mais recente disponível até 24 horas antes dessa medição. Mostra as duas datas e indica «Sem dados suficientes» se faltar uma referência.

## API e sincronização

Usa o prefixo /api/v1. Documenta pedidos, respostas e erros no README.md.

| Método e rota | Comportamento |
| --- | --- |
| POST /observations | Validar a identidade da conta, o evento e os pontos opcionais. Criar ou atualizar a conta e guardar o registo |
| GET /accounts | Listar contas com resumo e datas relevantes |
| GET /accounts/:id/history | Devolver observações e pontuações com filtros de período e paginação por cursor |

- Valida tipos, limites, datas e campos permitidos no Worker. Rejeita valores ambíguos. Exemplifica no README.md como introduzir 1 234 567 pontos.
- Aceita reenvios idênticos do mesmo event_id sem duplicar dados. Responde com 201 na criação, 200 na repetição e 409 se o mesmo identificador surgir com conteúdo diferente.
- Guarda eventos pendentes em armazenamento local persistente da extensão antes do envio. Conserva o identificador original. Repete falhas temporárias com intervalos crescentes e respeita Retry-After. Em caso de erro de autenticação ou validação, mostra o problema e permite corrigir a credencial ou consultar os diagnósticos sem editar a observação manualmente.
- Apresenta os estados «Pendente», «Sincronizado» e «Erro». Evita registos redundantes provocados por várias alterações na mesma página.

## Privacidade e ambientes

- Protege todas as rotas de dados. Para o primeiro teste local, usa uma credencial de desenvolvimento configurada fora do código e introduzida pelo utilizador. Antes de publicar, implementa autenticação privada com credenciais revogáveis por dispositivo e acesso autenticado ao painel.
- Não incluas segredos nos pacotes, no Git, em URLs ou em registos de diagnóstico. Fornece exemplos de configuração com valores fictícios. Exclui credenciais locais, estado do Wrangler e exportações reais do Git.
- Restringe permissões e origens ao necessário. Não peças acesso a todos os sites. Valida as mensagens internas da extensão e fixa os destinos permitidos da API. Aplica HTTPS fora do ambiente local.
- Usa Wrangler e D1 locais nos testes. Mantém os ambientes separados. Não publiques, apliques migrações remotas ou elimines dados reais sem autorização explícita.

## Critérios de aceitação

Cria comandos na raiz para instalação reproduzível, migrações locais, dados de demonstração, desenvolvimento, lint, verificação de tipos, testes e compilação. Documenta os comandos efetivos e os diretórios dos pacotes a carregar em cada navegador.

Testa pelo menos os seguintes casos.

1. Duas contas homónimas em mundos diferentes mantêm históricos independentes. Mudar o nome de uma conta preserva os registos.
2. Uma observação às 10h e uma atualização às 10h05 não produzem dois inícios de sessão. Sem confirmação, o último início de sessão continua desconhecido.
3. Duas medições de 1 000 e 1 250 pontos, separadas por 24 horas, mostram +250. Um campo ausente não apaga o valor anterior.
4. Uma falha de rede seguida de reinício e reenvio guarda uma única observação. Uma observação antiga recebida mais tarde mantém a cronologia correta.
5. Pedidos sem autenticação ou com dados inválidos não alteram a D1. A repetição de um identificador com dados diferentes gera conflito.
6. Os dois pacotes são compilados. Verifica a configuração, a sincronização e a consulta do histórico em Chrome e Firefox quando disponíveis.

Antes de concluir cada tarefa, executa as verificações relevantes. Indica o que alteraste, os testes executados, as limitações encontradas e como reproduzir o resultado. Distingue a compilação dos testes efetivamente realizados em cada navegador.

## Referências oficiais

- [Regras do Ikariam](https://forum.ikariam.gameforge.com/forum/thread/284-regras-do-jogo/) e [esclarecimento sobre scripts e extensões](https://forum.ikariam.gameforge.com/forum/thread/20581-sobre-utiliza%C3%A7%C3%A3o-de-scripts-e-addons/)
- [Cloudflare Workers](https://developers.cloudflare.com/workers/) e [integração com a D1](https://developers.cloudflare.com/d1/get-started/)
- [Permissões no Chrome](https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions) e [execução em segundo plano no Firefox](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Background_scripts)

## Continuidade entre sessões

Ler docs/estado.md e docs/cloudflare.md antes de retomar. Manter a identidade visual comum a MaravilhaBasket e Denarius; atualizar docs/estado.md após alterações relevantes. Usar Docker para os ambientes, nunca incluir secrets/ ou os respetivos valores no Git, pacotes ou respostas. O utilizador configura os recursos Cloudflare; confirmar explicitamente antes de qualquer publicação ou migração remota.

## Preferências atuais da aplicação Android

- Histórico de observações: máximo de dez registos em cada página, com navegação anterior/seguinte e número da página; gráfico independente da paginação.
- Ícones nos botões, mantendo os rótulos claros. Menu Sobre no estilo de MaravilhaBasket com versão instalada, crédito Desenvolvido por Rui Ribeiro e GitHub @ruialexrib. Splash breve com a mesma identidade visual, ícone, versão e créditos.

## Publicação do código

Manter o README público em inglês, seguindo a estrutura do MaravilhaBasket. Não incluir endereços reais, identificadores D1, credenciais, HTML capturado ou artefactos compilados. Guardar a configuração da instalação em secrets/ e executar node scripts/check-public.mjs antes de publicar. Um resultado inconclusivo sobre Git ou dependências impede a aprovação final.
