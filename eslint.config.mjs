// Lint do Balcão (gates G2 e G5). Rodado por ./scripts/gates.sh sobre api/ e web/ inteiros.
// Não acrescente "ignores" de arquivos de api/src ou web/src: só node_modules e dist ficam de fora.
import js from '@eslint/js'
import { defineConfig } from 'eslint/config'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
import tseslint from 'typescript-eslint'

const FONTES = '{ts,tsx,mts,cts,js,jsx,mjs,cjs}'

const MSG_G5_API = '[G5] process.env só em api/src/config/. Leia o valor lá e passe por parâmetro (docs/gates.md#g5).'
const MSG_G5_WEB = '[G5] import.meta.env só em web/src/config/. Importe o valor de lá (docs/gates.md#g5).'

// G5 na API: qualquer acesso ao objeto process que não seja um método inofensivo (process.cwd(), process.exit()).
const g5Api = [
  { selector: "MemberExpression[object.name='process'][property.name='env']", message: MSG_G5_API },
  { selector: "MemberExpression[object.name='process'][computed=true]", message: MSG_G5_API },
  { selector: "MemberExpression[property.name='process'], MemberExpression[property.value='process']", message: MSG_G5_API },
  { selector: ":not(MemberExpression) > Identifier[name='process']", message: MSG_G5_API },
  {
    selector:
      "ImportDeclaration[source.value=/^(node:)?process$/], TSImportEqualsDeclaration[moduleReference.expression.value=/^(node:)?process$/], CallExpression[callee.name='require'][arguments.0.value=/^(node:)?process$/], ImportExpression[source.value=/^(node:)?process$/]",
    message: MSG_G5_API,
  },
]

// G5 no front: import.meta.env em qualquer forma (import.meta.url continua livre).
const g5Web = [
  { selector: "MemberExpression[object.type='MetaProperty'][property.name='env']", message: MSG_G5_WEB },
  { selector: "MemberExpression[object.type='MetaProperty'][computed=true]", message: MSG_G5_WEB },
  { selector: ':not(MemberExpression) > MetaProperty', message: MSG_G5_WEB },
]

// G11 (regra própria): nenhum endereço fixo no código. Porta, host e pasta temporária fixos
// impediam duas cópias de rodarem juntas (CORS em localhost:5173, front em localhost:4000, anexos em /tmp).
const ENDERECO = '/(localhost|127\\.0\\.0\\.1|0\\.0\\.0\\.0):\\d+|^\\/tmp\\//'
const MSG_G11 = '[G11] Endereço fixo (porta, localhost ou /tmp). Leia de api/src/config/ ou web/src/config/; quem gera os valores é ./scripts/subir.sh (docs/gates.md#g11).'
const g11 = [
  { selector: `Literal[value=${ENDERECO}]`, message: MSG_G11 },
  { selector: `TemplateElement[value.raw=${ENDERECO}]`, message: MSG_G11 },
]

// G13 (regra própria): a seed roda a cada subida, então só upsert.
const g13 = [
  {
    selector: "CallExpression[callee.property.name=/^(create|createMany|createManyAndReturn)$/]",
    message: '[G13] A seed roda a cada ./scripts/subir.sh: use upsert, nunca create/createMany direto (docs/gates.md#g13).',
  },
]

export default defineConfig(
  { ignores: ['**/node_modules/**', '**/dist/**'] },
  // Comentário de supressão não vale: vira aviso, e --max-warnings=0 reprova.
  { linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: 'error' } },
  {
    files: [`**/*.${FONTES}`],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { args: 'after-used', argsIgnorePattern: '^_', caughtErrors: 'all' }],
      '@typescript-eslint/ban-ts-comment': ['error', { 'ts-expect-error': true, 'ts-ignore': true, 'ts-nocheck': true }],
    },
  },
  { files: ['api/**', 'scripts/**', '*.{js,mjs,cjs}'], languageOptions: { globals: globals.node } },
  {
    files: ['web/**'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'error' },
  },
  // no-restricted-syntax: o último bloco que casa com o arquivo vence, então cada bloco lista tudo o que vale ali.
  // A exceção que define a G5: os módulos de config podem ler o ambiente (mas continuam sem endereço fixo, G11).
  { files: [`api/src/**/*.${FONTES}`], rules: { 'no-restricted-syntax': ['error', ...g5Api, ...g11] } },
  { files: ['api/src/config/**'], rules: { 'no-restricted-syntax': ['error', ...g11] } },
  { files: [`web/src/**/*.${FONTES}`], rules: { 'no-restricted-syntax': ['error', ...g5Web, ...g11] } },
  { files: ['web/src/config/**'], rules: { 'no-restricted-syntax': ['error', ...g11] } },
  { files: [`api/prisma/**/*.${FONTES}`], rules: { 'no-restricted-syntax': ['error', ...g13] } },
)
