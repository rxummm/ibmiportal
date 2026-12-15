<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { EChartsCoreOption } from 'echarts/core'
import type { EChartsType } from '../utils/echarts'

const props = withDefaults(
  defineProps<{
    /** ECharts option，变化时整体替换 */
    option: EChartsCoreOption
    /** 图表高度，例如 '260px' */
    height?: string
    /** 无障碍描述 */
    ariaLabel?: string
  }>(),
  { height: '260px', ariaLabel: '' },
)

const container = ref<HTMLElement | null>(null)
let chart: EChartsType | null = null
let observer: ResizeObserver | null = null
let disposed = false

function resize(): void {
  chart?.resize()
}

// ECharts 体积较大：图表挂载后再异步加载（模块内已按需注册用到的图表）。
async function setupChart(): Promise<void> {
  if (!container.value) return
  const { init } = await import('../utils/echarts')
  // 加载期间组件可能已卸载或容器已移除。
  if (disposed || !container.value) return
  chart = init(container.value)
  chart.setOption(props.option)
  window.addEventListener('resize', resize)
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(resize)
    observer.observe(container.value)
  }
}

onMounted(setupChart)

onBeforeUnmount(() => {
  disposed = true
  window.removeEventListener('resize', resize)
  observer?.disconnect()
  chart?.dispose()
  chart = null
})

watch(
  () => props.option,
  (option) => chart?.setOption(option, true),
  { deep: true },
)
</script>

<template>
  <div ref="container" class="app-chart" :style="{ height }" role="img" :aria-label="ariaLabel" />
</template>

<style scoped>
.app-chart {
  width: 100%;
}
</style>
