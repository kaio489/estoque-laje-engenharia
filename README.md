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
- A Skill Alexa ainda não está vinculada; a interface descreve a integração futura. Não há confirmação ou consulta por voz habilitada nesta versão.

## Testes

`node test-rules.cjs` verifica os cálculos, saldo negativo, restituição de empréstimos, renderização lógica dos módulos, persistência local e estrutura ZIP/XLSX. O teste não envia ou grava dados reais.
