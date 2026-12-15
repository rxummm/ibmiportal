<script setup lang="ts">
// 统一空态外观：说明文字 + 可选操作按钮。
// 需要更复杂的操作时用默认插槽覆盖按钮。
withDefaults(
  defineProps<{
    description?: string
    imageSize?: number
    actionLabel?: string
    actionType?: 'default' | 'primary' | 'success' | 'warning' | 'info' | 'danger'
  }>(),
  {
    description: '',
    imageSize: 64,
    actionLabel: '',
    actionType: 'default',
  },
)

const emit = defineEmits<{ action: [] }>()
</script>

<template>
  <el-empty :description="description" :image-size="imageSize">
    <slot>
      <el-button v-if="actionLabel" :type="actionType" plain @click="emit('action')">
        {{ actionLabel }}
      </el-button>
    </slot>
  </el-empty>
</template>
