/**
 * lunar-javascript 官方未提供类型声明，这里只声明本项目用到的部分。
 * 参考：https://github.com/6tail/lunar-javascript
 */
declare module 'lunar-javascript' {
  interface Lunar {
    getMonth(): number
    getDay(): number
    getMonthInChinese(): string
    getDayInChinese(): string
  }

  interface Solar {
    getLunar(): Lunar
  }

  interface SolarFactory {
    fromDate(date: Date): Solar
  }

  const lunar: {
    Solar: SolarFactory
  }

  export = lunar
}
