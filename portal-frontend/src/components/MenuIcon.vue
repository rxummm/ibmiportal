<script setup>
import { computed } from 'vue'
import * as ElementPlusIcons from '@element-plus/icons-vue'

// 图标名来自后端菜单（如 "Folder"），按 Element Plus 图标导出名解析。
const props = defineProps({
  name: { type: String, default: '' },
})

const icon = computed(() => ElementPlusIcons[props.name] || ElementPlusIcons.Menu)
</script>

<template>
  <component :is="icon" />
</template>
