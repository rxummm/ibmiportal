/**
 * ECharts 按需注册。
 *
 * 单独成模块的原因：EChart.vue 用 import() 异步加载它，而这里的静态具名导入
 * 仍然可以被 tree-shaking 裁剪。若在组件里直接 `import('echarts/charts')`，
 * 运行时拿到的是完整命名空间，构建器无法裁剪，会把全部图表都打进来。
 */
import { init, use } from 'echarts/core'
import { BarChart, PieChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

use([BarChart, PieChart, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer])

export { init }
export type { EChartsType } from 'echarts/core'
