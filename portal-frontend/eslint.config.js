import js from '@eslint/js'
import globals from 'globals'
import pluginVue from 'eslint-plugin-vue'
import tsParser from '@typescript-eslint/parser'
import tsPlugin from '@typescript-eslint/eslint-plugin'
import prettier from 'eslint-config-prettier'

/**
 * ESLint flat config：
 * - JS 推荐规则 + Vue essential 规则；
 * - `<script lang="ts">` 交给 @typescript-eslint/parser 解析；
 * - 关闭与 Prettier 冲突的格式规则（格式交给 `npm run format`）；
 * - 浏览器代码与 Node 脚本分别声明全局变量。
 */
export default [
  // src/types/api.d.ts 由 openapi-typescript 生成（npm run gen:api），禁止手改。
  { ignores: ['dist/**', 'node_modules/**', 'coverage/**', 'src/types/api.d.ts'] },

  js.configs.recommended,
  ...pluginVue.configs['flat/essential'],

  {
    files: ['**/*.{js,mjs,vue}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.node },
      parserOptions: {
        // .vue 里的 <script lang="ts"> 需要 TypeScript 解析器。
        parser: tsParser,
      },
    },
    plugins: {
      '@typescript-eslint': tsPlugin,
    },
    rules: {
      // 视图组件按路由 name 命名（如 orders / password），不强制多词。
      'vue/multi-word-component-names': 'off',
      // TS 版本能识别类型位置，避免把函数类型里的参数名误报为未使用。
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },

  prettier,
]
