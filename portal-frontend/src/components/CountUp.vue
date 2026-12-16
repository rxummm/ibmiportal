<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'

// 数字滚动：值变化时用 requestAnimationFrame 从当前值过渡到目标值。
// 系统开启“减少动效”时直接显示最终值。
const props = withDefaults(
  defineProps<{
    value: number
    /** 动画时长（毫秒） */
    duration?: number
    /** 小数位数 */
    decimals?: number
  }>(),
  { duration: 800, decimals: 0 },
)

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

// 当前展示的数值（动画中间值），最终一定会收敛到 value。
const current = ref(prefersReducedMotion() ? props.value : 0)
const text = computed(() => current.value.toFixed(props.decimals))

let frame = 0
let startedAt = 0
let from = current.value
let to = props.value

function cancel(): void {
  if (frame) {
    cancelAnimationFrame(frame)
    frame = 0
  }
}

function step(now: number): void {
  const progress = Math.min((now - startedAt) / Math.max(props.duration, 1), 1)
  // ease-out cubic：先快后慢，数字停下时不突兀。
  const eased = 1 - Math.pow(1 - progress, 3)
  current.value = from + (to - from) * eased
  if (progress < 1) {
    frame = requestAnimationFrame(step)
  } else {
    frame = 0
    current.value = to
  }
}

function animate(target: number): void {
  cancel()
  if (
    prefersReducedMotion() ||
    props.duration <= 0 ||
    typeof requestAnimationFrame !== 'function'
  ) {
    current.value = target
    return
  }
  from = current.value
  to = target
  startedAt = performance.now()
  frame = requestAnimationFrame(step)
}

watch(() => props.value, animate, { immediate: true })
onBeforeUnmount(cancel)
</script>

<template>
  <span class="count-up">{{ text }}</span>
</template>

<style scoped>
.count-up {
  font-variant-numeric: tabular-nums;
}
</style>
