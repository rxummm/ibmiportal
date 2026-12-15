<script setup lang="ts">
import { computed } from 'vue'
import type { Component } from 'vue'
import * as ElementPlusIcons from '@element-plus/icons-vue'

// 图标名来自后端菜单（如 "Folder"），按 Element Plus 图标导出名解析。
const props = withDefaults(
  defineProps<{
    name?: string
  }>(),
  { name: '' },
)

// 图标集合的键是运行时字符串，这里收窄为可索引的记录。
const icons = ElementPlusIcons as unknown as Record<string, Component>

const icon = computed(() => icons[props.name] || ElementPlusIcons.Menu)
</script>

<template>
  <component :is="icon" />
</template>
