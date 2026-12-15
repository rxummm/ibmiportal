<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { init, use } from 'echarts/core'
import { BarChart, PieChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

// 只注册实际用到的图表与组件，避免把整个 ECharts 打进首屏。
use([BarChart, PieChart, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer])

const props = defineProps({
  /** ECharts option，变化时整体替换 */
  option: { type: Object, required: true },
  /** 图表高度，例如 '260px' */
  height: { type: String, default: '260px' },
  /** 无障碍描述 */
  ariaLabel: { type: String, default: '' },
})

const container = ref(null)
let chart = null
let observer = null

function resize() {
  chart?.resize()
}

onMounted(() => {
  if (!container.value) return
  chart = init(container.value)
  chart.setOption(props.option)
  window.addEventListener('resize', resize)
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(resize)
    observer.observe(container.value)
  }
})

onBeforeUnmount(() => {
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
