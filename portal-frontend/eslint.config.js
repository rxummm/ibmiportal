import js from '@eslint/js'
import globals from 'globals'
import pluginVue from 'eslint-plugin-vue'
import prettier from 'eslint-config-prettier'

/**
 * ESLint flat config：
 * - JS 推荐规则 + Vue essential 规则；
 * - 关闭与 Prettier 冲突的格式规则（格式交给 `npm run format`）；
 * - 浏览器代码与 Node 脚本分别声明全局变量。
 */
export default [
  { ignores: ['dist/**', 'node_modules/**', 'coverage/**'] },

  js.configs.recommended,
  ...pluginVue.configs['flat/essential'],

  {
    files: ['**/*.{js,mjs,vue}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      // 视图组件按路由 name 命名（如 orders / password），不强制多词。
      'vue/multi-word-component-names': 'off',
      // 允许以 _ 开头的占位参数（例如事件回调里不使用的参数）。
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },

  prettier,
]
