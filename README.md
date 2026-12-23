# CNC Church | Cadastro de Membros

Página para cadastrar e consultar os membros da CNC Church, pelo computador ou pelo celular.

- Acesso com usuário e senha **de cada pessoa da equipe** (aba **Equipe**, só o administrador vê). O primeiro administrador entra com o usuário `gilberto` e a senha que ele combinou (a senha não fica escrita em lugar nenhum do GitHub)
- Ficha de novos membros
- Busca por nome completo ou telefone
- Lista de todos os cadastrados, com filtros (membros, não membros, batizados, querem servir)
- Edição de fichas e botão para chamar no WhatsApp
- Exclusão de fichas pela lixeira ao lado de cada pessoa (ou pelo botão "Excluir ficha" dentro da ficha), com confirmação; apaga também da planilha
- Bilhete de aniversário no canto da tela, no dia e 2 dias antes, com atalho para o WhatsApp (aparece sempre que a página é aberta)
- Contorno azul e bolinho em quem faz aniversário hoje, amanhã ou daqui a 2 dias (nas listas, na busca e na ficha)
- Números da igreja na página inicial: membros, cadastrados que ainda não são membros, batizados e quem quer servir
- Download de todas as fichas em planilha (CSV)
- **Agenda semestral**: compromissos (título, data, início e término, local, tipo, ministério e descrição) com calendário do mês, lista do semestre por mês, filtros por tipo, aniversários dos membros automáticos e compartilhar no WhatsApp. No Início, o cartão "Próximos compromissos" mostra os 3 próximos. Os compromissos ficam na aba "Agenda" da planilha, criada sozinha no primeiro uso
- **Escala do mês**: 6 escalas (Diácono, Recepção, Intercessão, Ofertório, Mídia e Projeção), com mais de uma pessoa por escala e a mesma pessoa em várias. **Montar mês** cria os dias pelos eventos fixos (quinta, domingo e Santa Ceia no 2º domingo, com a função "Servir a Santa Ceia"); **Gerar aleatório** sorteia seguindo as escalas e restrições de dia de cada ficha; dá para trocar, substituir (marcar falta), travar e tirar pessoas, editar ou cancelar um dia, criar eventos especiais e funções extras. **Publicar** gera imagem (WhatsApp) ou PDF do mês ou de um dia só, e avisa quando algo mudou depois de publicar. Os eventos fixos, quantidades e publicações ficam na aba "Escala" da planilha, criada sozinha
- **Tema escuro (preto e grafite)**: botão ☀️/🌙 no canto superior esquerdo de todas as telas; o site lembra a escolha em cada aparelho. As cores ficam em `css/tema-escuro.css`, gerado por `ferramentas/gerar-tema-escuro.py` a partir do `css/estilo.css` (os ajustes à mão ficam no fim do arquivo, depois de "AJUSTES"). As imagens da escala continuam no visual claro
- **Imagem junto no WhatsApp**: escala (mês ou dia) e compromissos com escala vão com a imagem. No celular abre o Compartilhar com imagem e texto; no computador aparece a imagem e as opções: Compartilhar do Windows (imagem e texto juntos), copiar a imagem e abrir o WhatsApp (colar com Ctrl+V) ou baixar
- **Mídias**: fotos e artes guardadas no Google Drive da igreja, na **qualidade original** e sem limite de quantidade (o limite é o espaço do Drive, mostrado no topo). **Álbuns** por data e tema (tema e tipo editáveis: Culto, Santa Ceia, Evento, Batismo, Jovens, Conferência ou outro), ligados à agenda: ao criar, o site sugere o compromisso do dia, e o compromisso mostra o álbum dele. Filtros por tipo e ano e busca. **Arquivos da igreja** para logos e artes de uso fixo. Subir várias fotos de uma vez (ou arrastar para o álbum), tela cheia com setas e deslizar, baixar, mover entre álbuns, escolher capa, apagar (vai para a lixeira do Drive) e **enviar no WhatsApp** (celular: abre o compartilhar com a foto; computador: baixa o original para anexar). Arquivos acima de 20 MB (vídeos longos) vão direto pelo Drive, no botão "Abrir no Drive"; o que for colocado direto no Drive também aparece no site. As pastas "Mídias CNC Church / Arquivos da igreja / Álbuns" são criadas sozinhas. Precisa do script versão 3 (passos em "Atualizar o script para Mídias")
- **Script da planilha flexível (versão 2)**: cria sozinho as colunas de campos novos e as abas de listas novas que o site passar a usar, sem apagar nem reordenar nada do que existe. Depois de instalar esta versão, mudanças comuns no site não precisam de nova atualização do script
- A agenda, a foto e a pergunta "Já está servindo na CNC?" só ficam guardadas depois de atualizar o script da planilha com o `backend/planilha-google.gs` atual (Extensões > Apps Script, colar, Salvar; depois Implantar > Gerenciar implantações > Editar > Nova versão > Implantar)
- **Foto de perfil** em cada ficha (opcional), mostrada na lista e no aviso de aniversário. No aviso, o botão **Enviar foto e mensagem** manda os dois para o WhatsApp: no celular abre o compartilhar (escolha o WhatsApp); no computador a foto é copiada e a conversa abre com a mensagem pronta, é só colar (Ctrl+V). Para a foto ficar guardada, a planilha precisa estar com o script atual de `backend/planilha-google.gs` (Implantar > Gerenciar implantações > Editar > Nova versão)
- Ao atualizar a página já logado, continua logado e volta para a mesma tela (ou a mesma ficha)
- **Início em painel**: topo azul com saudação conforme a hora, data de hoje e resumo (aniversários de hoje e fichas dos últimos 7 dias), busca grande (tecla `/`), gráfico de membros, batizados e quem quer servir em %, aniversariantes dos próximos 7 dias com WhatsApp e os 6 últimos cadastros
- **Nova ficha com coluna azul ao lado**: foto e prévia da pessoa (nome, idade e estado civil) que se monta enquanto digita, e as etapas 1 Dados pessoais, 2 Caminhada, 3 Situação e observações
- **Pergunta "Já está servindo na CNC?"** na ficha (Sim/Não; no Sim, "Em qual área atua na CNC?" com sugestões), cartão "Onde servem na CNC" no Início com a quantidade por área, com cartão "Já servem na CNC" no Início separado de "Querem servir", filtro na lista de Membros e coluna no exportar. Precisa do script atual da planilha (coluna `servindoCNC`)
- **Login novo**: logo grande à esquerda com "Ficha de Membros" e "Conectados no céu", e o cartão de entrar à direita (no celular, tudo em uma coluna)
- **Membros com filtros na lateral**: topo azul com a busca, filtros com a quantidade de cada um, ordem A–Z ou Recentes, botão de WhatsApp em cada pessoa

## Estrutura

```
index.html                 página (front)
css/estilo.css             visual
js/config.js               endereço da planilha Google (a única coisa a configurar)
js/app.js                  funcionamento da página
js/jesus.js                animação do Jesus na tela de login (desligada: não é carregada pelo index.html)
img/logo-cnc.png           logo da CNC Church
backend/planilha-google.gs back: script da planilha Google que guarda as fichas
```

Não tem nada para instalar nem compilar: são arquivos estáticos.

## 1. Colocar no ar com o GitHub Pages

1. Crie um repositório no GitHub (ex.: `cnc-church-cadastro`) e envie todos os arquivos desta pasta, com o `index.html` na raiz.
2. No repositório: **Settings > Pages**. Em "Build and deployment", Source: **Deploy from a branch**, Branch: **main**, pasta **/ (root)**. Salve.
3. Em um ou dois minutos o site fica em `https://SEU-USUARIO.github.io/cnc-church-cadastro/`.

Num repositório público, qualquer pessoa pode ver o código (inclusive a senha que está em `js/app.js`). As fichas não ficam no GitHub: ficam na planilha Google (passo 2) ou no próprio aparelho.

## 2. Ligar a planilha Google (o back)

**Já feito nesta versão:** a planilha "CNC Church - Membros" e o script estão criados na conta do Gilberto, e o endereço já está em `js/config.js`. Os passos abaixo só servem para refazer tudo em outra conta.

Sem este passo, cada aparelho guarda só as próprias fichas. Com ele, todos veem e editam as mesmas fichas, e a planilha serve de backup.

1. Em drive.google.com, crie uma planilha chamada "CNC Church - Membros".
2. Menu **Extensões > Apps Script**. Apague o que estiver lá, cole todo o conteúdo de `backend/planilha-google.gs` e salve.
3. **Implantar > Nova implantação**. Tipo: **App da Web**. Executar como: **Eu**. Quem pode acessar: **Qualquer pessoa**. Clique em Implantar e autorize com a sua conta.
4. Copie o endereço que termina em `/exec`.
5. Em `js/config.js`, cole o endereço entre as aspas:
   ```js
   const ENDERECO_PLANILHA = 'https://script.google.com/macros/s/.../exec';
   ```
   e envie a alteração para o GitHub.
6. Abra o site: embaixo da página inicial deve aparecer "Dados guardados na planilha da igreja", com a bolinha verde.

### Atualizar o script (carregador: cole uma vez só)

No Apps Script fica só o **carregador** (`backend/carregador.gs`). Ele busca o código de verdade (`backend/planilha-google.gs`) aqui no GitHub e roda. Cada mudança publicada no GitHub chega sozinha na planilha em até 10 minutos, sem colar nada nem publicar nova versão. Se o GitHub sair do ar ou vier código com erro, o carregador continua com a última versão boa.

1. Abra a planilha "CNC Church - Membros" > **Extensões > Apps Script**.
2. Em **Código.gs**: apague tudo, cole o conteúdo de `backend/carregador.gs` e **Salvar**.
3. Em **appsscript.json** (se não aparecer: engrenagem **Configurações do projeto** > marcar **Mostrar arquivo de manifesto "appsscript.json" no editor**): apague tudo, cole `backend/appsscript.json` e **Salvar**.
4. Escolha a função **autorizarDrive** > **Executar** > **Revisar permissões** > sua conta > **Avançado > Acessar ... (não seguro)** > **Permitir**.
5. **Implantar > Gerenciar implantações** > lápis (**Editar**) > Versão: **Nova versão** > **Implantar**. O endereço `/exec` continua o mesmo.

Para puxar o código novo na hora (sem esperar 10 minutos): no site, botão **Atualizar agora** do aviso no Início, ou no Apps Script rode **atualizarAgora**. Quem muda o script: aumente `VERSAO` em `backend/planilha-google.gs` e `VERSAO_SCRIPT` em `js/app.js`. Se um dia precisar de uma permissão nova do Google (ex.: Gmail), aí sim será preciso mudar o `appsscript.json` e autorizar de novo.

O script confere usuário e senha a cada pedido: quem tiver só o endereço do script não consegue ler as fichas.

## Equipe: acessos, permissões e histórico

- Quem entra com perfil **Administrador** vê a aba **Equipe** (ícone de escudo).
- **Novo acesso**: escolha a pessoa na lista de membros; o site preenche o usuário (`nome.sobrenome`) e a **senha fixa** (primeiro nome + 3 últimos números do telefone). Dá para mudar antes de salvar. A pessoa não consegue trocar a senha.
- **Acesso compartilhado**: marque a opção e escolha 2 ou mais pessoas (ex.: os pastores). Todas usam o mesmo usuário e senha e veem a mesma coisa. No histórico, o que fizerem aparece com o nome do acesso (ex.: "Pastores").
- **Perfis prontos**: Administrador, Pastor (ver tudo, sem editar nada), Secretaria, Líder de escala, Mídia, Só consulta, ou Personalizado (marque Ver / Criar e editar / Excluir em cada parte do site). "Dados sensíveis" = telefone e observações da ficha.
- **Histórico**: tudo o que cada pessoa fez, com o antes e o depois. Ficha excluída pode ser **restaurada** pelo histórico.
- **Esqueci minha senha** (na tela de entrar): avisa o administrador (aparece um 🔔 na aba Equipe) e mostra o WhatsApp do administrador, se ele tiver colocado o telefone no próprio acesso.
- Errou a senha 3 vezes: aquele usuário fica bloqueado por 15 minutos. Maiúsculas e minúsculas tanto faz.
- Tudo fica na planilha, nas abas **Acessos** (usuários e senhas: só o dono da planilha vê), **Historico** e **PedidosSenha**. Quem barra o que cada um pode fazer é o script da planilha, não só a tela.
- A senha do primeiro administrador não fica escrita no código (só a "impressão digital" dela). Depois da primeira entrada, ela fica na aba Acessos e pode ser trocada na aba Equipe.

## Testar no computador

Abra o `index.html` direto no navegador, ou rode na pasta:
```
py -m http.server 8000
```
e acesse http://localhost:8000.
