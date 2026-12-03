# Estudômetro

## Executar e testar

Na pasta que contém index.html, execute `python -m http.server 8000`. Abra http://localhost:8000/ para usar o app. Para o teste do banco, abra http://localhost:8000/test.html e pressione **Executar teste**. A página recarrega automaticamente e deve mostrar **PASSOU**. O teste usa um banco temporário exclusivo. Mantenha a mesma origem (protocolo, endereço e porta) para acessar seus registros em execuções futuras.

## Publicar gratuitamente no GitHub Pages

1. Entre no GitHub e crie um repositório **público**, por exemplo `estudometro`. O GitHub Free permite usar Pages em repositórios públicos.
2. Em **Add file → Upload files**, envie o conteúdo desta pasta mantendo a estrutura. Na raiz da branch `main` devem ficar `index.html`, `manifest.json` e `sw.js`, ao lado de `src/`, `styles/`, `vendor/`, `icons/` e `audio/`. Inclua também `account.html`, `assets/` e `test.html`, usado pelo cache offline. Confirme com **Commit changes**.
3. Abra **Settings → Pages → Build and deployment**. Escolha **Deploy from a branch**, selecione **main**, pasta **/(root)** e clique em **Save**.
4. Quando a publicação terminar, use **Visit site**. Para esse nome de repositório, o endereço será `https://SEU-USUARIO.github.io/estudometro/`. O projeto é estático, com recursos locais, com chave publicável para as funções de conta e sem etapa de compilação. [Documentação do GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
5. Para conferir o caminho de subdiretório antes de publicar, rode `python -m http.server 8000` **na pasta que contém a pasta estudometro** e abra `http://localhost:8000/estudometro/`.

## Instalar no Galaxy Tab e usar offline

Abra o endereço HTTPS publicado no tablet com conexão disponível. No Chrome, abra **⋮ → Adicionar à tela inicial** ou **Instalar e criar atalho → Instalar**, dependendo da versão. No Samsung Internet, procure **Adicionar página a → Tela inicial** ou a opção de instalação do app. Após o primeiro carregamento completo, feche e abra pelo ícone em modo avião. A primeira instalação do cache precisa baixar também a fonte e a biblioteca de gráficos. [Instalação de apps da Web no Android](https://support.google.com/chrome/answer/9658361?hl=pt-BR)

O IndexedDB pertence à origem e ao navegador. Para levar o histórico da prévia local para o endereço publicado, exporte o JSON na origem antiga e importe-o no novo endereço.

## Notificações, bloqueio de tela e bateria

Em **Ajustes → Controle na barra de notificações**, habilite o recurso e permita notificações. Inicie uma sessão pelo botão. O app usa áudio PCM silencioso em loop e envia os metadados de mídia da matéria e do tempo ativo a cada 30 segundos enquanto o navegador executa o app. A notificação de estudo informa a hora inicial. **Pausar** grava a pausa no banco; **Finalizar** pausa a contagem e abre o formulário de foco. O Android decide quais controles exibe e pode suspender a execução em segundo plano. Ao voltar, o visor usa a diferença dos timestamps gravados.

No Galaxy Tab, abra **Ajustes do sistema → Apps → Estudômetro → Bateria → Sem restrições**, se essa opção estiver disponível. Quando a instalação for um atalho, a opção de bateria pode estar associada ao Chrome ou ao Samsung Internet. A mudança nesse caso vale para o navegador. Para verificar o comportamento real, bloqueie a tela durante uma sessão, aguarde pelo menos um minuto e compare o tempo ao voltar.

## Exportar, restaurar e apagar

Em **Ajustes → Backup**, escolha se quer incluir exemplos. Toque em **Exportar backup JSON** e salve o arquivo com data pelo compartilhamento do sistema ou pelo download. A exportação inclui todas as sessões individuais, pausas, rascunho ativo, matérias, provas, metas e demais ajustes. O lembrete aparece quando passam sete dias desde o último backup ou, no primeiro uso, desde os primeiros dados guardados.

Em **Importar backup JSON**, selecione o arquivo e confira as quantidades antes de restaurar. **Mesclar** compara os timestamps dos registros. Se houver duas sessões diferentes em andamento, finalize a local e tente novamente. **Substituir** oferece exportar os dados atuais e exige digitar **SUBSTITUIR**. A gravação ocorre em uma única transação.

**Ajustes → Armazenamento** informa a persistência concedida pelo navegador, o espaço estimado, a quantidade de sessões e as datas da primeira sessão e do último backup. Para apagar o banco, use **Apagar todos os dados**, exporte antes se desejar, marque a confirmação e digite **APAGAR**.

## Persistência

src/storage.js concentra a API assíncrona. A versão 1 cria as coleções subjects, sessions, active e settings. A versão 2 acrescenta índices por início e matéria. Para evoluir o esquema, acrescente uma migração ao fim da lista. Alterações de versão fecham conexões anteriores. Uma falha de upgrade reverte toda a migração.

As sessões têm id, subjectId, start, end, duration, pauses, focus, note, isExample, createdAt e updatedAt. Instantes são milissegundos Unix. A duração é tempo ativo em milissegundos. Cada pausa tem start e end. Uma pausa aberta tem end nulo. A matéria mantém seu UUID ao ser arquivada. Ajustes usam pares chave/valor. Sessões finalizadas são mantidas individualmente, inclusive quando sua matéria está arquivada.

startSession, setPaused e finishSession persistem as transições. A finalização lê a sessão atual, remove o rascunho e insere a sessão definitiva em uma única transação. O teste provoca uma colisão de ID para verificar a reversão e depois finaliza normalmente, recarrega a página e compara todos os campos.

src/dates.js trabalha no fuso local do navegador no momento da consulta. Intervalos incluem o início e excluem o fim. endOfDay devolve a próxima meia-noite local, considerando mudanças no horário de verão. splitByLocalDay desconta as pausas e retorna apenas dias com tempo ativo. startOfWeek aceita 0 (domingo) a 6 (sábado).

## Etapa B — cronômetro e matérias

Abra a página inicial pelo servidor local. Crie uma matéria, selecione-a e inicie uma sessão. Recarregue durante a contagem e novamente durante uma pausa. O tempo ativo deriva dos timestamps e dos intervalos de pausa no IndexedDB. Finalizar pausa a contagem durante a avaliação. Cancelar essa avaliação deixa a sessão pausada para retomada.

Espaço controla a contagem na tela do cronômetro. Os atalhos 1 e 2 abrem Cronômetro e Matérias. Os controles de formulário mantêm seus atalhos nativos. Use o botão no alto do cronômetro para ampliar e Esc para voltar. Manter tela ligada solicita o Screen Wake Lock quando a página está visível e o cronômetro está rodando.

O resumo considera sessões concluídas e desconta pausas. A meta diária inicial é de duas horas e pode ser alterada tocando em seu valor. O gráfico mostra os últimos sete dias. Em Matérias é possível editar, arquivar, restaurar e excluir. A exclusão exige confirmação e preserva as sessões registradas.

## Etapa C — histórico e registro manual

Abra Histórico pela navegação ou pela tecla 3. Cada sessão aparece uma vez, no dia local de início. Os filtros de matéria e período funcionam juntos. Uma sessão que começa antes do período e termina dentro dele também aparece, com sua duração ativa integral. O resumo do cronômetro atribui apenas o tempo ativo correspondente a cada dia.

Em Registro manual, informe matéria, início e fim com data, foco e anotação opcional. Para atravessar a meia-noite, escolha a data seguinte no campo Fim. Editar mantém o ID e a data de criação. Ao deslocar o início de uma sessão cronometrada, as pausas acompanham o deslocamento. O formulário sinaliza se o novo fim cortar uma pausa. Excluir solicita confirmação e atualiza o resumo após a gravação.

A página test.html também verifica criação, edição e exclusão em um banco temporário e confere o total de tempo, a contagem e as notas usadas pelo resumo após cada operação.

## Atualizações da prévia

Ajustes mostra a versão carregada e permite escolher Animações. Automático acompanha a preferência de movimento do sistema; Ligadas e Reduzidas são preferências locais persistentes. O modo reduzido usa fades de 120 ms.

Ao publicar mudanças nos arquivos do app, incremente CACHE_VERSION em src/version.js e atualize a lista de recursos de sw.js caso existam arquivos novos. O service worker prepara o cache completo antes de ativar a versão e remove os caches antigos do Estudômetro no mesmo escopo. Ao voltar à aba com conexão, o app verifica atualizações. Quando aparecer o aviso de nova versão, toque em **Atualizar**.

## Etapa D1 — estatísticas

Abra Estatísticas ou pressione 4. Para explorar um histórico variado, use Ajustes → Gerar dados de exemplo. O conjunto abrange até 69 dias. Em Ajustes, Remover exemplos pede confirmação e preserva as sessões reais e as matérias usadas por elas.

Os totais, a maior sessão e a duração média consideram somente o tempo ativo no período escolhido. Uma sessão que atravessa dois dias conta uma vez. A sequência atual admite que hoje ainda não tenha havido estudo quando ontem encerrou uma sequência. O recorde considera a matéria e o período filtrados. A média móvel usa sete dias corridos, incluindo os seis anteriores ao primeiro ponto. Dias sem estudo valem zero.

Os comparativos usam dias equivalentes do período anterior. Com base zero, a interface mostra “Sem base anterior” quando há estudo atual, ou 0% quando ambos são zero. A previsão soma o realizado no mês da matéria escolhida ao ritmo médio observado nos dias do filtro dentro do mês, multiplicado pelos dias restantes.

No card de distribuição, 0% mantém todas as matérias separadas. Na evolução, Área acumulada soma os períodos sucessivos e exibe a meta diária acumulada para os dias do filtro. Os gráficos usam o Chart.js 4.4.9 local. A biblioteca e os módulos da D1 integram o cache offline.

Na raiz do app, execute os testes puros com Node 22.7 ou posterior:
```sh
node --test tests/stats.test.mjs
```

## Atividade anual, provas e metas

Em Estatísticas, toque em uma célula do mapa anual para consultar o tempo ativo. Ele usa a matéria selecionada, o primeiro dia da semana de Ajustes e uma janela móvel de doze meses.

Em Ajustes, cadastre provas e eventos com data local. Eventos sem hora permanecem na agenda até o fim do dia. Eventos com hora passam para Passadas após o minuto agendado. O card do cronômetro abre as próximas provas. A migração 3 adiciona o repositório de eventos ao IndexedDB.

O backup JSON em Ajustes inclui sessões, matérias, provas, sessão em andamento e configurações. Mesclar conserva, para cada ID, o registro com updatedAt mais recente. Em empate, conserva o local. Ajustes sem timestamp mantêm o valor local em caso de conflito. Substituir exige digitar SUBSTITUIR e oferece exportação antes da restauração.

Configure as metas globais em horas (por exemplo, 1,5 h para 90 minutos). A meta diária inicial é 2 h e a semanal começa em sete vezes a diária até ser configurada. As barras consideram sessões concluídas, com pausas descontadas e divisão por dia local. As metas em Estatísticas são globais, independentemente dos filtros dos gráficos.

Para executar todos os testes unitários, use `node --test tests/*.test.mjs`.

## Avatar da sessão

As quatro ilustrações vetoriais ficam em `assets/avatar/` e usam a mesma caixa de 1024 × 1024. O estágio muda ao completar 30, 120 e 240 minutos ativos, inclusive se o estudo atravessar a meia-noite. Ajuste os três limites em **Ajustes → Avatar da sessão**. A conclusão exibe por um instante a duração salva e o estágio atingido. A pausa e o modo de movimento reduzido suspendem os efeitos contínuos.

O original do ícone é `assets/icon-source.svg`. As versões para instalação são rasterizadas com fundo #1f211c; as versões maskable reservam uma margem de 20%.

## Ativar contas e sincronização no Supabase Free

1. Crie ou abra o projeto no plano Free. Habilite a Data API com o schema `public` exposto. Em **SQL Editor → New query**, cole o conteúdo completo de `supabase/schema.sql` e execute **Run**. O script cria tabelas, índices, políticas, funções e o bucket privado de avatares em uma transação. Mantenha o acesso automático a novas tabelas desativado.
   Em seguida, execute `supabase/migracao-admin.sql`. O último comentário contém o comando de promoção manual pelo e-mail do Auth.
   Por último, após a migração administrativa, aplique `supabase/migracao-status-ao-vivo.sql` para habilitar presença e distribuição por matéria por período.
2. Em **Authentication → Sign In / Providers**, habilite e-mail/senha e desative **Confirm email** para o cadastro direto solicitado. Defina senha mínima de **10 caracteres**. Em **URL Configuration**, configure **Site URL** como `https://gbmottacr.github.io/estudometro/` e adicione às URLs permitidas `https://gbmottacr.github.io/estudometro/account.html?recovery=1` e `http://localhost:8000/account.html?recovery=1`. No template de recuperação mantenha o link de confirmação gerado pelo Supabase. [Redirecionamento do Auth](https://supabase.com/docs/guides/auth/redirect-urls)
3. Após cadastrar as contas desejadas, desative **Allow new users to sign up**. As contas existentes continuam podendo entrar. O remetente padrão do Supabase só envia recuperação para e-mails da equipe do projeto. Para recuperar contas de amigos, configure um SMTP próprio em Auth e teste o link com um endereço externo. [Envio de e-mails no Supabase](https://supabase.com/docs/guides/auth/auth-smtp)
4. Em **Realtime → Settings**, desative **Allow public access**. O canal privado da conta recebe apenas avisos para consultar novamente as permissões. A aba Amigos revalida ao ganhar foco, ao reconectar e ao receber um evento privado. O contador de presença usa o relógio local. [Autorização do Realtime](https://supabase.com/docs/guides/realtime/authorization)
5. A URL e a chave publicável ficam em `src/config.js`. O SDK 2.120.0 e a licença estão em `vendor/`. O PWA instala esses arquivos localmente. Todas as chamadas à nuvem passam diretamente ao host configurado. Publique pelo procedimento de GitHub Pages acima, incluindo a nova página de conta e todos os módulos.
6. Abra Ajustes e confira a versão **2026.12.03.8**. Na primeira entrada escolha **Continuar sem conta** para reencontrar o banco de estudo usado pelas versões anteriores. Cada conta começa com seu próprio banco. Para levar os estudos do modo sem conta, exporte nele e importe a cópia na conta desejada.

### Sincronização, saída e privacidade

O IndexedDB guarda cada alteração e a entrada da fila juntas. O servidor compara `updated_at` para resolver conflitos e atribui uma revisão em ordem de gravação. O cursor de leitura usa essa revisão para também encontrar alterações antigas que só chegaram ao servidor hoje. Exclusões deixam marcas que os demais aparelhos recebem. A sincronização inclui sessões finalizadas, matérias, provas e preferências de estudo. A sessão em andamento, os exemplos, a permissão de notificações e os lembretes deste aparelho ficam locais.

Em **Encerrar sessão**, confirme a saída para limpar a cópia já sincronizada. Quando houver registros pendentes, exemplos locais ou uma sessão em andamento, você pode exportar um backup, manter a cópia neste aparelho ou apagá-la. Já **Apagar todos os dados** dentro de uma conta sincroniza a exclusão dos registros de estudo. O botão no perfil para excluir a conta também remove o cadastro e a foto. Antes de entregar um aparelho compartilhado, exporte a cópia desejada e saia com a opção de limpeza.

No modo offline, Amigos identifica a última consulta guardada nesta aba. Uma mudança remota de visibilidade só pode chegar quando a conexão voltar. A busca, os pedidos e a edição de perfil exigem conexão. A comparação usa dias civis de São Paulo e semana iniciada na segunda-feira.

### Verificação

- Execute `node --test tests/*.test.mjs`. Para repetir os testes opcionais de banco em memória, em uma cópia de desenvolvimento instale `npm install --no-save --package-lock=false fake-indexeddb@6.2.8 @electric-sql/pglite@0.6.1` e rode `node tests/cloud-indexeddb.mjs` e `node tests/security-postgres.mjs`. Esses pacotes servem somente para os testes. O teste PostgreSQL simula Auth, Storage e transporte Realtime e usa uma collation de teste.
- Execute o [roteiro de permissões com duas contas](supabase/SEGURANCA.md) para validar a integração com os serviços reais.
- No Galaxy Tab, instale a atualização, inicie e finalize uma sessão em modo avião, feche e reabra o app, reconecte e confira a sessão em outro aparelho. Teste também a escolha da foto na galeria, recuperação por e-mail, logout com limpeza, notificações após trocar de conta e a leitura dos gráficos de comparação em tela dividida.

## Blocos de estudo e presença

No cronômetro, escolha **Regressivo** e a duração antes de iniciar. Ao terminar o bloco, finalize com a nota de foco ou continue no modo livre. Se o sistema suspender o app, a pausa é registrada no prazo original ao reabrir. O som depende de o navegador poder executar áudio naquele momento.

Em **Amigos**, o indicador de estudo usa o canal privado existente e um contador local. Uma presença publicada perde a validade após 12 horas. Com compartilhamento por matéria, a comparação também mostra a distribuição no período selecionado.
