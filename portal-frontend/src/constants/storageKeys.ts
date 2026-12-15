/**
 * localStorage 键统一登记处。
 * 所有键都带项目前缀，避免同一浏览器下多个前端互相覆盖。
 */
export const STORAGE_KEYS = {
  locale: 'ibmiportal-locale',
  collapsed: 'ibmiportal-collapsed',
  theme: 'ibmiportal-theme',
  themeColor: 'ibmiportal-theme-color',
  visitedViews: 'ibmiportal-visited-views',
  orderColumns: 'ibmiportal-orders-columns',
  helpContent: 'ibmiportal-help-content',
  tableDensity: 'ibmiportal-table-density',
  tableColumnWidths: 'ibmiportal-table-column-widths',
  savedFilters: 'ibmiportal-saved-filters',
  calendarEventMeta: 'ibmiportal-calendar-event-meta',
  formDraftPrefix: 'ibmiportal-form-draft',
  sessionSync: 'ibmiportal-session-sync',
} as const
