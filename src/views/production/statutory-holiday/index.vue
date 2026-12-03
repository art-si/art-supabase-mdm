<template>
  <ArtPermissionGuard permission="MdmStatutoryHoliday:View" resource-name="法定节假日">
    <div class="holiday-page business-workspace-page art-full-height">
      <BusinessWorkspaceHeader
        eyebrow="STATUTORY HOLIDAY CALENDAR"
        title="法定节假日"
        description="统一维护生产组织法定假期与调休区间，配置结果会自动标识到工厂日历。"
        icon="ri:calendar-event-line"
        :tags="[
          { label: '组织假期日历', type: 'primary', effect: 'plain' },
          { label: '系统组织联动', type: 'success', effect: 'light' }
        ]"
        :metrics="workspaceMetrics"
      >
        <template #actions>
          <BusinessTableWorkspaceActions
            :table="tableQueryRef"
            :show-display-controls="viewMode === 'list'"
          />
        </template>
      </BusinessWorkspaceHeader>

      <div class="holiday-page__viewbar">
        <div>
          <strong>{{ viewMode === 'calendar' ? '月历配置' : '明细管理' }}</strong>
          <span>{{
            viewMode === 'calendar' ? '点击日期即可新增安排' : '支持筛选、批量删除与导入导出'
          }}</span>
        </div>
        <ElSegmented v-model="viewMode" :options="viewOptions" />
      </div>

      <ArtSectionCard
        v-show="viewMode === 'calendar'"
        class="holiday-page__calendar-card"
        title="假期日历"
        subtitle="区间内每一天都会显示对应假期；点击标签可直接编辑。"
        :loading="calendarLoading"
        :error="calendarError"
        :min-height="520"
        @retry="loadCalendarRows"
      >
        <template #actions>
          <ElButton @click="resetCalendarFilters"
            ><ArtSvgIcon icon="ri:restart-line" />重置</ElButton
          >
          <ElButton type="primary" @click="loadCalendarRows"
            ><ArtSvgIcon icon="ri:search-line" />查询</ElButton
          >
        </template>

        <template #toolbar
          ><div class="holiday-page__calendar-filters">
            <ElTreeSelect
              v-model="calendarFilters.organizationId"
              :data="organizationTree"
              :props="organizationTreeProps"
              node-key="id"
              value-key="id"
              check-strictly
              filterable
              clearable
              default-expand-all
              placeholder="全部公司/组织"
            />
            <ElSelect v-model="calendarFilters.holidayType" clearable placeholder="全部假期类型">
              <ElOption
                v-for="item in holidayTypeOptions"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </ElSelect>
            <ElDatePicker
              class="w-full!"
              v-model="calendarFilters.year"
              type="year"
              value-format="YYYY"
              format="YYYY 年"
              :clearable="false"
            />
          </div>
        </template>
        <ElCalendar v-model="calendarDate" class="holiday-page__calendar">
          <template #header="{ date }">
            <div class="holiday-page__calendar-header">
              <ElButton text aria-label="上个月" @click="shiftMonth(-1)"
                ><ArtSvgIcon icon="ri:arrow-left-s-line"
              /></ElButton>
              <strong>{{ date }}</strong>
              <ElButton text aria-label="下个月" @click="shiftMonth(1)"
                ><ArtSvgIcon icon="ri:arrow-right-s-line"
              /></ElButton>
            </div>
          </template>
          <template #date-cell="{ data }">
            <div
              class="holiday-page__day"
              :class="{ 'is-other-month': data.type !== 'current-month' }"
            >
              <span class="holiday-page__day-heading">
                <span>{{ dayjs(data.day).date() }}</span>
                <button
                  type="button"
                  :aria-label="`${data.day}，新增节假日安排`"
                  title="新增当天安排"
                  v-if="hasAuth('MdmStatutoryHoliday:Add')"
                  @click="openDialog(undefined, data.day)"
                  ><ArtSvgIcon icon="ri:add-line"
                /></button>
              </span>
              <span class="holiday-page__events">
                <button
                  v-for="holiday in getDayHolidays(data.day).visible"
                  :key="holiday.id"
                  type="button"
                  class="holiday-page__event"
                  :disabled="!hasAuth('MdmStatutoryHoliday:Edit')"
                  :class="{
                    'is-work': holiday.holidayType === 'makeup_work',
                    'is-rest': holiday.holidayType === 'compensatory_leave'
                  }"
                  :title="`${resolveHolidayType(holiday.holidayType)} · ${holiday.organization.organizationName}`"
                  @click.stop="openDialog(holiday)"
                  >{{
                    holiday.holidayType === 'makeup_work'
                      ? '班 · 补班'
                      : holiday.holidayType === 'compensatory_leave'
                        ? '休 · 调休'
                        : resolveHolidayType(holiday.holidayType)
                  }}</button
                >
                <small v-if="getDayHolidays(data.day).remaining"
                  >+{{ getDayHolidays(data.day).remaining }}</small
                >
              </span>
            </div>
          </template>
        </ElCalendar>
      </ArtSectionCard>

      <ArtTableQuery
        v-show="viewMode === 'list'"
        ref="tableQueryRef"
        v-model="searchQuery"
        :api-fn="fetchTableData"
        :search-items="searchItems"
        :columns-factory="columnsFactory"
        :header-actions="headerActions"
        header-actions-placement="workspace"
        :search-bar-props="{ span: 8, labelWidth: 88, showExpand: false }"
        :table-props="{
          rowKey: 'id',
          tableLayout: 'fixed',
          emptyText: '暂无节假日安排',
          emptyDescription: '可点击“新增”或在月历中选择日期配置。'
        }"
        focusable
      />

      <StatutoryHolidayDialog ref="dialogRef" @success="handleSaveSuccess" />
    </div>
  </ArtPermissionGuard>
  <MasterDataDeleteGuard ref="deleteGuardRef" />
</template>

<script setup lang="tsx">
  import { createDateTimeFormatter } from '@/utils/ui/format'

  import { toDictionaryOption } from '@/utils/form/option'

  import { computed, onMounted, reactive, ref, shallowRef, watch } from 'vue'
  import { storeToRefs } from 'pinia'
  import { useAuth } from '@/hooks/core/useAuth'
  import BusinessTableRowActions from '@/components/business/business-table-row-actions/index.vue'
  import dayjs from 'dayjs'
  import { ElMessage } from 'element-plus'
  import type { SearchFormItem } from '@/components/core/forms/art-search-bar/index.vue'
  import type {
    ArtTableQueryExcelColumn,
    ArtTableQueryExpose,
    ArtTableQueryHeaderAction,
    ArtTableQueryHeaderActionContext
  } from '@/components/core/tables/art-table-query/index.vue'
  import type { ColumnOption } from '@/types'
  import { buildSupabasePageRange } from '@/utils/supabase/pagination'
  import TreeUtils from '@/utils/tree'
  import { notifyFriendlyError } from '@/hooks/core/useArtFeedback'
  import { useRecordDeleteGuard } from '@/hooks/core/useRecordDeleteGuard'
  import MasterDataDeleteGuard from '@/components/business/master-data-delete-guard/index.vue'
  import { useTenantScopeStore } from '@/store/modules/tenant-scope'
  import { useUserStore } from '@/store/modules/user'
  import { fetchOrganizationOptionsTree } from '@/api/system-manage'
  import ArtButtonTable from '@/components/core/forms/art-button-table/index.vue'
  import ArtDictDisplay from '@/components/core/base/art-dict-display/index.vue'
  import ArtSectionCard from '@/components/core/surfaces/art-section-card/index.vue'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import BusinessTableWorkspaceActions from '@/components/business/business-table-workspace-actions/index.vue'
  import BusinessWorkspaceHeader, {
    type BusinessWorkspaceMetric
  } from '@/components/business/business-workspace-header/index.vue'
  import {
    deleteStatutoryHolidays,
    fetchStatutoryHolidayList,
    saveStatutoryHoliday,
    type StatutoryHoliday,
    type StatutoryHolidaySearchParams
  } from '@mdm/api'
  import StatutoryHolidayDialog, {
    type StatutoryHolidayDialogOpenData
  } from './modules/statutory-holiday-dialog.vue'

  const formatTableDateTime = createDateTimeFormatter({
    format: 'YYYY-MM-DD HH:mm',
    emptyText: '—',
    invalidText: '—'
  })

  defineOptions({ name: 'MdmStatutoryHoliday' })
  type Organization = Api.SystemManage.OrganizationListItem
  type TableParams = StatutoryHolidaySearchParams &
    Pick<Api.Common.PaginationParams, 'current' | 'size'>
  interface DialogExpose {
    handleOpen: (data: StatutoryHolidayDialogOpenData) => Promise<void>
  }
  interface HolidayImportRow {
    organizationCode: string
    holidayType: string
    startDate: string
    endDate: string
    remark?: string
  }

  const { hasAuth } = useAuth()
  const { deleteGuardRef, deleteRecords, deleteBusy } = useRecordDeleteGuard(
    'smis_statutory_holiday',
    '节假日安排'
  )
  const userStore = useUserStore()
  const tenantScope = useTenantScopeStore()
  const { getDictMap } = storeToRefs(userStore)
  const treeUtils = new TreeUtils({ idKey: 'id', parentKey: 'parentId', childrenKey: 'children' })
  const tableQueryRef = ref<ArtTableQueryExpose>()
  const dialogRef = ref<DialogExpose>()
  const organizationTree = shallowRef<Organization[]>([])
  const calendarRows = shallowRef<StatutoryHoliday[]>([])
  const calendarLoading = ref(false)
  const calendarError = ref<string | null>(null)
  let calendarRequest = 0
  const calendarDate = ref(dayjs().startOf('month').toDate())
  const viewMode = ref<'calendar' | 'list'>('calendar')
  const viewOptions = [
    { label: '月历配置', value: 'calendar' },
    { label: '明细列表', value: 'list' }
  ]
  const searchQuery = ref<StatutoryHolidaySearchParams>({ year: dayjs().year() })
  const calendarFilters = reactive<{ organizationId?: string; holidayType?: string; year: string }>(
    { year: dayjs().format('YYYY') }
  )
  const organizationTreeProps = { children: 'children', label: 'organizationName', value: 'id' }

  const holidayTypeOptions = computed(() =>
    (getDictMap.value.smisHolidayType ?? []).map(toDictionaryOption)
  )
  const getDayHolidays = computed(() => {
    const rows = calendarRows.value
    const entries = new Map<string, { visible: StatutoryHoliday[]; remaining: number }>()
    return (date: string) => {
      const cached = entries.get(date)
      if (cached) return cached
      // The calendar and the RPC both use YYYY-MM-DD date keys.
      const holidays = rows.filter(({ startDate, endDate }) => startDate <= date && date <= endDate)
      const entry = { visible: holidays.slice(0, 3), remaining: Math.max(0, holidays.length - 3) }
      entries.set(date, entry)
      return entry
    }
  })
  const flatOrganizations = computed(() => treeUtils.treeToList(organizationTree.value))
  const resolveHolidayType = (value: string): string =>
    holidayTypeOptions.value.find((item) => item.value === value)?.label || value
  const workspaceMetrics = computed<BusinessWorkspaceMetric[]>(() => [
    {
      label: '当前年度',
      value: calendarFilters.year,
      description: '日历展示年度',
      icon: 'ri:calendar-2-line'
    },
    {
      label: '假期安排',
      value: calendarRows.value.length,
      description: '当前筛选范围',
      icon: 'ri:calendar-event-line'
    },
    {
      label: '覆盖组织',
      value: new Set(calendarRows.value.map((row) => row.organizationId)).size,
      description: '已配置公司/组织',
      icon: 'ri:organization-chart',
      tone: 'success'
    },
    {
      label: '调休安排',
      value: calendarRows.value.filter((row) => row.holidayType === 'compensatory_leave').length,
      description: '当前年度调休区间',
      icon: 'ri:refresh-line',
      tone: 'warning'
    }
  ])
  const searchItems = computed<SearchFormItem[]>(() => [
    {
      label: '公司/组织',
      key: 'organizationId',
      type: 'treeSelect',
      props: {
        data: organizationTree.value,
        props: organizationTreeProps,
        nodeKey: 'id',
        valueKey: 'id',
        checkStrictly: true,
        filterable: true,
        clearable: true,
        defaultExpandAll: true,
        placeholder: '全部公司/组织'
      }
    },
    {
      label: '假期类型',
      key: 'holidayType',
      type: 'select',
      props: { options: holidayTypeOptions.value, clearable: true, placeholder: '全部类型' }
    },
    {
      label: '年度',
      key: 'year',
      type: 'date',
      props: {
        type: 'year',
        valueFormat: 'YYYY',
        format: 'YYYY 年',
        clearable: true,
        class: '!w-full'
      }
    }
  ])
  const excelColumns: ArtTableQueryExcelColumn[] = [
    { key: 'organizationCode', title: '组织编码', required: true },
    { key: 'holidayType', title: '假期类型', required: true },
    { key: 'startDate', title: '开始日期', required: true },
    { key: 'endDate', title: '结束日期', required: true },
    { key: 'remark', title: '备注' }
  ]
  const importRows = async (rows: unknown[]): Promise<void> => {
    for (const raw of rows as HolidayImportRow[]) {
      const organization = flatOrganizations.value.find(
        (item) => item.organizationCode === String(raw.organizationCode).trim()
      )
      if (!organization?.id) throw new Error(`未找到组织编码：${raw.organizationCode}`)
      const type = holidayTypeOptions.value.find(
        (item) => item.value === raw.holidayType || item.label === raw.holidayType
      )
      if (!type) throw new Error(`无法识别假期类型：${raw.holidayType}`)
      await saveStatutoryHoliday({
        organizationId: organization.id,
        holidayType: type.value,
        startDate: dayjs(raw.startDate).format('YYYY-MM-DD'),
        endDate: dayjs(raw.endDate).format('YYYY-MM-DD'),
        remark: raw.remark || ''
      })
    }
    await loadCalendarRows()
  }
  const headerActions = computed<ArtTableQueryHeaderAction[]>(() => [
    {
      permission: 'MdmStatutoryHoliday:Add',
      type: 'add',
      label: '新增节假日',
      onClick: () => openDialog()
    },
    {
      permission: 'MdmStatutoryHoliday:Import',
      type: 'import',
      importColumns: excelColumns,
      importApi: importRows,
      onImportError: () => {
        ElMessage.error('导入失败，请检查组织编码、假期类型与日期格式')
      }
    },
    {
      permission: 'MdmStatutoryHoliday:Export',
      type: 'export',
      exportFilename: '法定节假日',
      exportSheetName: '法定节假日',
      exportColumns: excelColumns,
      exportApi: async () => ({
        data: (
          await fetchStatutoryHolidayList({ ...searchQuery.value, from: 0, to: 4999 })
        ).data.map((row) => ({
          organizationCode: row.organization.organizationCode,
          holidayType: resolveHolidayType(row.holidayType),
          startDate: row.startDate,
          endDate: row.endDate,
          remark: row.remark || ''
        }))
      })
    },
    {
      permission: 'MdmStatutoryHoliday:Delete',
      type: 'delete',
      confirm: false,
      disabled: () => deleteBusy.value,
      content: ({ selectedCount }: ArtTableQueryHeaderActionContext) =>
        `确定删除选中的 ${selectedCount} 条节假日安排吗？删除后无法恢复。`,
      onClick: async ({ selectedRows }) => {
        await removeHolidays(selectedRows as StatutoryHoliday[])
      }
    }
  ])
  const columnsFactory = (): ColumnOption<StatutoryHoliday>[] => [
    { type: 'selection', width: 48 },
    { type: 'globalIndex', label: '序号', width: 76 },
    {
      prop: 'organization',
      label: '公司/组织',
      minWidth: 210,
      formatter: (row) => (
        <div class="holiday-page__organization">
          <strong>{row.organization.organizationName}</strong>
          <small>{row.organization.organizationCode}</small>
        </div>
      )
    },
    {
      prop: 'holidayType',
      label: '假期类型',
      width: 120,
      formatter: (row) => (
        <ArtDictDisplay dictCode="smisHolidayType" value={row.holidayType} display="tag" />
      )
    },
    {
      prop: 'startDate',
      label: '日期区间',
      minWidth: 210,
      formatter: (row) => (
        <div class="holiday-page__period">
          <strong>
            {row.startDate} 至 {row.endDate}
          </strong>
          <small>共 {dayjs(row.endDate).diff(dayjs(row.startDate), 'day') + 1} 天</small>
        </div>
      )
    },
    { prop: 'remark', label: '备注', minWidth: 220, showOverflowTooltip: true },
    {
      prop: 'updateTime',
      label: '更新时间',
      width: 156,
      formatter: (row) => formatTableDateTime(row.updateTime)
    },
    {
      prop: 'operation',
      label: '操作',
      width: 112,
      fixed: 'right',
      formatter: (row) => (
        <BusinessTableRowActions>
          <ArtButtonTable
            type="edit"
            permission="MdmStatutoryHoliday:Edit"
            onClick={() => openDialog(row)}
          />
          <ArtButtonTable
            type="delete"
            permission="MdmStatutoryHoliday:Delete"
            onClick={() => void handleDelete(row)}
          />
        </BusinessTableRowActions>
      )
    }
  ]
  const fetchTableData = (params: TableParams) => {
    const { from, to } = buildSupabasePageRange({ current: params.current, size: params.size })
    return fetchStatutoryHolidayList({
      organizationId: params.organizationId,
      holidayType: params.holidayType,
      year: params.year ? Number(params.year) : undefined,
      from,
      to
    })
  }
  const loadOrganizations = async (): Promise<void> => {
    const revision = tenantScope.revision
    try {
      const response = await fetchOrganizationOptionsTree({ status: '1' })
      if (tenantScope.revision === revision) organizationTree.value = response.data ?? []
    } catch (error) {
      if (tenantScope.revision === revision)
        notifyFriendlyError(error, '组织加载失败，请刷新后重试')
    }
  }
  const loadCalendarRows = async (): Promise<void> => {
    const request = ++calendarRequest
    const revision = tenantScope.revision
    const isCurrent = () => calendarRequest === request && tenantScope.revision === revision
    calendarLoading.value = true
    calendarError.value = null
    try {
      const { data, error } = await fetchStatutoryHolidayList({
        organizationId: calendarFilters.organizationId,
        holidayType: calendarFilters.holidayType,
        year: Number(calendarFilters.year),
        from: 0,
        to: 4999
      })
      if (!isCurrent()) return
      if (error) throw error
      calendarRows.value = data
    } catch {
      if (isCurrent()) calendarError.value = '节假日日历加载失败，请稍后重试'
    } finally {
      if (isCurrent()) calendarLoading.value = false
    }
  }
  const shiftMonth = (offset: number): void => {
    calendarDate.value = dayjs(calendarDate.value).add(offset, 'month').toDate()
  }
  const resetCalendarFilters = (): void => {
    Object.assign(calendarFilters, {
      organizationId: undefined,
      holidayType: undefined,
      year: dayjs().format('YYYY')
    })
    calendarDate.value = dayjs().startOf('month').toDate()
    void loadCalendarRows()
  }
  const openDialog = (row?: StatutoryHoliday, selectedDate?: string): void => {
    if (!hasAuth(row ? 'MdmStatutoryHoliday:Edit' : 'MdmStatutoryHoliday:Add')) return
    void dialogRef.value?.handleOpen({
      organizations: organizationTree.value,
      row,
      selectedDate,
      defaultOrganizationId: calendarFilters.organizationId
    })
  }
  const handleSaveSuccess = async (type: 'add' | 'edit'): Promise<void> => {
    await (type === 'add'
      ? tableQueryRef.value?.refreshCreate()
      : tableQueryRef.value?.refreshUpdate())
    await loadCalendarRows()
  }
  const handleDelete = async (row: StatutoryHoliday): Promise<void> => removeHolidays([row])
  async function removeHolidays(rows: StatutoryHoliday[]): Promise<void> {
    const resources = rows.map((row) => ({
      id: row.id || '',
      label: `${resolveHolidayType(row.holidayType)} · ${row.startDate} 至 ${row.endDate}`
    }))
    await deleteRecords({
      resources,
      permission: 'MdmStatutoryHoliday:Delete',
      remove: () => deleteStatutoryHolidays(resources.map((row) => row.id)),
      successMessage: '节假日安排已删除',
      onDeleted: async () => {
        await tableQueryRef.value?.refreshRemove()
        await loadCalendarRows()
      }
    })
  }
  watch(calendarDate, (value) => {
    const year = dayjs(value).format('YYYY')
    if (calendarFilters.year !== year) {
      calendarFilters.year = year
      void loadCalendarRows()
    }
  })
  watch(
    () => tenantScope.revision,
    () => {
      calendarRows.value = []
      organizationTree.value = []
      calendarFilters.organizationId = undefined
      searchQuery.value = { ...searchQuery.value, organizationId: undefined }
      void loadOrganizations()
      void loadCalendarRows()
    }
  )
  onMounted(() => {
    void userStore.ensureDictLoaded('smisHolidayType').catch((error: unknown) => {
      notifyFriendlyError(error, '假期类型加载失败，请刷新后重试')
    })
    void loadOrganizations()
    void loadCalendarRows()
  })
</script>

<style scoped lang="scss">
  .holiday-page {
    min-width: 0;

    &__viewbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 14px;
      background: var(--default-box-color);
      border: 1px solid var(--art-card-border);
      border-radius: var(--el-border-radius-base);
    }

    &__viewbar > div {
      display: grid;
      min-width: 0;
    }

    &__viewbar span {
      margin-top: 2px;
      font-size: 11px;
      color: var(--el-text-color-secondary);
    }

    &__calendar-card {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-height: 0;
      overflow: hidden;
    }

    &__calendar-filters {
      display: grid;
      grid-template-columns: minmax(220px, 1.35fr) minmax(160px, 1fr) 150px;
      gap: 12px;
    }

    &__calendar-filters > * {
      width: 100%;
      min-width: 0;
    }

    &__calendar {
      border-top: 1px solid var(--el-border-color-lighter);
    }

    &__calendar :deep(.el-calendar__header) {
      padding: 12px 4px;
    }

    &__calendar :deep(.el-calendar__body) {
      padding: 0;
    }

    &__calendar :deep(.el-calendar-day) {
      height: auto;
      min-height: 92px;
      padding: 0;
    }

    &__calendar-header {
      display: flex;
      gap: 12px;
      align-items: center;
      justify-content: center;
      width: 100%;
    }

    &__day {
      display: flex;
      flex-direction: column;
      gap: 5px;
      width: 100%;
      padding: 7px;
      color: var(--el-text-color-primary);
      text-align: left;
      background: transparent;
      border: 0;
    }

    &__day.is-other-month {
      color: var(--el-text-color-placeholder);
      opacity: 0.72;
    }

    &__events {
      display: grid;
      gap: 3px;
      min-width: 0;
    }

    &__day-heading {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    &__day-heading button {
      display: inline-grid;
      place-items: center;
      width: 22px;
      height: 22px;
      padding: 0;
      color: var(--theme-color);
      cursor: pointer;
      background: transparent;
      border: 0;
      border-radius: var(--el-border-radius-small);
    }

    &__day-heading button:hover,
    &__day-heading button:focus-visible {
      outline: 2px solid color-mix(in srgb, var(--theme-color) 35%, transparent);
      background: color-mix(in srgb, var(--theme-color) 10%, var(--el-bg-color));
    }

    &__event {
      padding: 2px 6px;
      overflow: hidden;
      text-overflow: ellipsis;
      font-size: 11px;
      color: var(--theme-color);
      white-space: nowrap;
      cursor: pointer;
      background: color-mix(in srgb, var(--theme-color) 9%, var(--el-bg-color));
      border: 1px solid color-mix(in srgb, var(--theme-color) 18%, transparent);
      border-radius: var(--el-border-radius-small);
    }

    :deep(.holiday-page__organization),
    :deep(.holiday-page__period) {
      display: grid;
      min-width: 0;
    }

    :deep(.holiday-page__organization small),
    :deep(.holiday-page__period small) {
      margin-top: 2px;
      font-size: 11px;
      color: var(--el-text-color-secondary);
    }

    :deep(.holiday-page__organization strong),
    :deep(.holiday-page__organization small),
    :deep(.holiday-page__period strong),
    :deep(.holiday-page__period small) {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    @media (width <= 760px) {
      &__calendar-filters {
        grid-template-columns: 1fr;
      }

      &__calendar :deep(.el-calendar-day) {
        min-height: 78px;
      }

      &__day {
        padding-inline: 3px;
      }

      &__event {
        padding-inline: 2px;
      }
    }
  }
</style>
