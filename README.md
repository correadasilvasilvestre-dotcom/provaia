# ProvaIA

Aplicação web para transformar provas em PDF em simulados de múltipla escolha com correção e diagnóstico de estudos por IA.

## Requisitos
- Node.js 20 ou superior
- Uma chave de API da OpenAI

## Executar localmente
1. Descompacte o projeto.
2. No terminal, entre na pasta `provaia`.
3. Instale as dependências:
   ```bash
   npm install
   ```
4. Copie `.env.example` para `.env`.
5. Abra `.env` e coloque sua chave em `OPENAI_API_KEY`. A chave fica no servidor e nunca deve ser colocada no JavaScript do navegador.
6. Inicie:
   ```bash
   npm start
   ```
7. Acesse http://localhost:3000

## O que já funciona
- Upload e validação de PDFs (até 20 MB).
- Extração de texto do PDF no servidor.
- Geração de questões e gabarito comentado pela IA.
- Questionário interativo, navegação, progresso e respostas.
- Nota, correção comentada e diagnóstico por assunto.
- Histórico local no navegador.

## Limitações e próximos passos
- PDFs escaneados como imagem precisam de OCR; esta versão avisa quando não consegue extrair texto.
- A IA pode cometer erros. Questões sinalizadas com `needsReview` devem ser conferidas no PDF original. Para provas oficiais, compare sempre o gabarito gerado com o oficial.
- O histórico desta versão fica no navegador utilizado. Para contas, sincronização e armazenamento de arquivos, adicione banco de dados e autenticação.
- Antes de publicar, configure HTTPS, limites de uso, autenticação, política de privacidade e monitoramento de custos da API.
