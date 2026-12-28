# Laje Engenharia — Central de Controle

Aplicação web estática para Vercel, com estoque, movimentações, empréstimos, locações, agenda, fornecedores, obras/destinos, relatórios e histórico.

## Executar

Sirva os arquivos com um servidor HTTP. A versão de demonstração é acessível com `?demo=1` e usa armazenamento local exclusivo (não compartilha dados com o ambiente real). A página sem esse parâmetro usa autenticação e banco Supabase.

`laje-config.js` contém a URL do projeto e uma chave **publicável**, não uma credencial administrativa. O acesso à tabela requer sessão de usuário e as políticas RLS verificam o proprietário confirmado no banco. Não insira chaves privadas nesse arquivo.

## Autenticação

O primeiro acesso do administrador usa um link/código recebido por e-mail, ou uma senha previamente cadastrada para uma conta confirmada. Em Authentication → URL Configuration → Redirect URLs no Supabase, adicione a URL pública exata do painel, mantendo as configurações de outras aplicações. Não altere o Site URL de projetos compartilhados sem avaliar o impacto. O e-mail do administrador é mantido na tabela privada de autorização, não no código.

## Regras de negócio

- Movimentações não permitem saldo negativo. Empréstimo baixa a quantidade disponível; sua devolução restitui a quantidade.
- Locações mensais contam períodos fixos de 30 dias, renovando-se integralmente no dia seguinte ao fim de cada ciclo. A forma diária e semanal utiliza ciclos de 1 e 7 dias. A forma por hora usa as horas registradas. Valores previstos e efetivamente pagos ficam separados.
- As locações renovam-se por cálculo de datas, sem depender de execução de job. Devoluções encerram o cálculo na data informada. O histórico por período é calculado a partir dessas datas.
- Notificações de navegador dependem de permissão e do painel estar aberto. PDF usa a opção de imprimir/salvar como PDF. Excel exporta um XLSX real.
- Os dados ficam em um documento de trabalho por proprietário, com controle otimista de revisão. Anexos são limitados a 700 KB por arquivo e o documento de trabalho tem limite de 12 MB.
- Alexa: Skill personalizada de desenvolvimento (pt-BR), somente consultas nesta versão. O painel permite configurar Skill ID, gerar código de uso único (10 min, até cinco tentativas) e revogar um dispositivo. O vínculo identifica a conta/dispositivo fornecidos pela Amazon; pessoas próximas ao Echo podem ouvir respostas. Nenhuma movimentação por voz é permitida nesta etapa.
- Backend isolado em `supabase/functions/laje-alexa` (assinatura RSA-SHA256, cadeia X.509, SAN, validade e timestamp validados com node-forge e âncoras RSA da lista Mozilla do Node, Skill ID e dispositivo verificados no banco). A migração `alexa/001_alexa.sql` cria apenas estruturas privadas da Laje. Não exponha a chave service role no navegador. 
- Na Amazon Developer Console: importe `alexa/pt-BR.json` no editor JSON do modelo de interação, salve/compile, selecione serviço HTTPS em Endpoint com certificado de subdomínio confiável e use `https://eiinxbucielyxvvedcqv.supabase.co/functions/v1/laje-alexa`. Habilite teste em Desenvolvimento na mesma conta Amazon do Echo. Configure o Skill ID no painel e diga “Alexa, abrir central da laje” e “vincular código [número]”. Não publique na loja sem revisar os requisitos de vinculação de conta e certificação da Amazon. O teste de ponta a ponta depende do dispositivo real.

## Testes

`node test-rules.cjs` verifica os cálculos, saldo negativo, restituição de empréstimos, renderização lógica dos módulos, persistência local e estrutura ZIP/XLSX. O teste não envia ou grava dados reais.
