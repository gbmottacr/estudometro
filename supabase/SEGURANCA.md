# Verificação de isolamento

Execute com duas contas de teste sob seu controle, A e B, em perfis de navegador separados. Use uma matéria, uma sessão finalizada com anotação e uma foto de teste em A. Em ambas as abas, abra o cronômetro e aguarde **Sincronizado**. Os exemplos abaixo usam o cliente já conectado da própria aba. O SQL Editor executa como proprietário e ignora as restrições normais do aplicativo.

1. Em A, copie o ID com `(await studyClient.auth.getUser()).data.user.id`. No console de B, defina `const a = 'UUID-COPIADO'`. Para cada tabela de estudo, execute `await studyClient.from('sessions').select('*').eq('user_id',a)` trocando o nome entre sessions, subjects, exams e user_settings. O resultado esperado é uma lista vazia, inclusive após aceitar amizade. Para profiles use a coluna id.
2. Ainda em B, tente `await studyClient.from('profiles').update({bio:'teste de isolamento'}).eq('id',a).select()` e `await studyClient.from('sessions').delete().eq('user_id',a)`. Espere zero linhas alteradas na primeira chamada e erro de permissão na segunda. Confira a bio e a sessão em A.
3. Em A, use “Só amigos”. Em B, busque o username exato. Confira que só o identificador público aparece, que a busca parcial não encontra A e que `await studyClient.rpc('est_compare',{target:a})` retorna null. A leitura `await studyClient.storage.from('avatars').download(a+'/avatar')` deve falhar.
4. Envie e aceite o pedido. Confira foto e bio. Com “Totais”, a comparação apresenta totais diários, semanal e sequência. Com “Por matéria”, também apresenta nomes de matérias e tempos agregados. Inspecione a resposta de est_compare. Nenhum nível retorna IDs de sessões, anotações ou pausas. Com “Nenhuma estatística”, a comparação fica indisponível. Com “Público”, uma busca exata pode exibir o perfil mesmo sem amizade.
5. Em A, mude para “Privado”. Reabra Amigos em B e repita a busca, o download da foto e a comparação. Espere perfil ausente, download negado e comparação indisponível. Volte a “Só amigos”, bloqueie B e repita as verificações em ambas as direções. Um novo pedido deve falhar.
6. Para testar a quota, antes de bloquear, envie e cancele pedidos entre as duas contas de teste até atingir 20 envios no mesmo dia UTC. A tentativa seguinte deve ser recusada. Aceites e cancelamentos não devolvem a quota. O teto de 50 amizades exige dados de teste adicionais.
7. No cadastro tente um username com espaço, um reservado e um duplicado com caixa diferente. Teste também no banco pelo cliente conectado com `await studyClient.from('profiles').update({username:'a b'}).eq('id',(await studyClient.auth.getUser()).data.user.id)`. A alteração deve falhar. Uma segunda troca de username dentro de sete dias também deve falhar.
8. Numa janela privada em modo sem conta, rode `const {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY}=await import('./src/config.js'); const visitante=supabase.createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,storageKey:'teste-anonimo'}})`. Execute `await visitante.from('profiles').select('*')` e repita com subjects, sessions, exams, user_settings, friendships e friend_request_limits. Espere erro de permissão em cada tabela e em `await visitante.rpc('est_find',{handle:'username-de-A'})`.
9. Exporte o backup de A e exclua a conta de teste pelo perfil. No painel verifique que o UUID sumiu de Authentication, das tabelas de estudo, de profiles, das duas posições em friendships e do contador de pedidos. Em Storage confirme a ausência de seu objeto. Teste a tentativa de novo login.

## O que as políticas protegem

- **Dados de estudo**. Cada leitura, inserção ou atualização confere o ID da conta autenticada. A exclusão cotidiana envia uma marca com data para que outros aparelhos apliquem a mesma mudança.
- **Perfil**. A tabela só permite acesso ao próprio perfil e atualização dos campos editáveis. A busca exata aplica visibilidade e bloqueios no servidor.
- **Amizades e limites**. O cliente chama funções específicas para cada operação. Elas conferem o papel de cada participante e serializam mudanças simultâneas antes de contar amigos ou pedidos.
- **Comparação**. A função confere a relação e o nível de compartilhamento a cada consulta. O servidor agrega o tempo ativo por dia civil, descontando pausas. As comparações usam o fuso de São Paulo e semana iniciada na segunda-feira, para que os dois perfis usem os mesmos limites.
- **Foto**. O bucket é privado. O dono edita somente o caminho do seu avatar. A leitura de uma foto de outra pessoa verifica a permissão para o objeto específico. O aplicativo usa download autenticado e uma URL temporária local.
- **Exclusão da conta**. A primeira função bloqueia novos uploads. A aplicação remove o arquivo pela API de Storage. A função final só então exclui o usuário, com remoção em cascata dos dados. Em caso de interrupção, repita a exclusão pelo perfil. [Remoção de objetos no Supabase](https://supabase.com/docs/guides/storage/management/delete-objects)

## Diagnóstico administrativo

Aplique `migracao-admin.sql` depois do esquema. Promova a conta de teste A com o comando comentado no fim da migração.

1. No cronômetro de B, execute `const b=(await studyClient.auth.getUser()).data.user.id; await studyClient.from('profiles').update({is_admin:true}).eq('id',b).select()`. Espere erro de permissão. Consulte o próprio perfil e confirme que o valor continua falso. A atualização da bio continua permitida.
2. Procure A pelo username, abra a lista de amigos e a comparação. As respostas das RPCs não contêm a coluna administrativa. A consulta direta da conta B ao perfil de A retorna zero linhas.
3. Sincronize em A e abra Ajustes. No SQL Editor altere o valor para false e sincronize outra vez. A seção e o botão devem desaparecer do DOM. Em modo sem conta ou na conta B, `document.getElementById('diagnostics')` deve retornar null. Ao sair, mesmo mantendo os estudos, a cópia local do perfil administrativo é removida.
