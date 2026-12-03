<template>
  <ArtDialog ref="dialogRef" size="lg" @close="clearRows"
    ><div ref="labelsRef" class="center-labels"
      ><div v-for="row in rows" :key="row.id" class="center-labels__item"
        ><QrcodeVue
          :value="row.qrToken"
          :size="144"
          level="M"
          render-as="canvas"
          :margin="4"
        /><strong>{{ row.code }}</strong
        ><span>{{ row.name }}</span></div
      ></div
    ></ArtDialog
  >
</template>
<script setup lang="ts">
  import { onBeforeUnmount, ref, shallowRef, watch } from 'vue'
  import QrcodeVue from 'qrcode.vue'
  import { ElMessage } from 'element-plus'
  import type { ArtDialogExpose } from '@/components/core/dialogs/art-dialog/types'
  import { useTenantScopeStore } from '@/store/modules/tenant-scope'
  import { createTenantScopeReadGuard, TenantScopeChangedError } from '@/utils/tenant-scope-context'
  import type { WorkCenter } from '@mdm/api'
  const dialogRef = ref<ArtDialogExpose>()
  const labelsRef = ref<HTMLElement>()
  const rows = shallowRef<WorkCenter[]>([])
  const tenantScope = useTenantScopeStore()
  function clearRows() {
    rows.value = []
  }
  watch(
    [() => tenantScope.effectiveTenantId, () => tenantScope.revision],
    () => {
      if (!rows.value.length) return
      clearRows()
      void dialogRef.value?.handleClose(true)
    },
    { flush: 'sync' }
  )
  onBeforeUnmount(clearRows)
  async function handleOpen(data: WorkCenter[]) {
    const assertScope = createTenantScopeReadGuard()
    rows.value = data
    await dialogRef.value?.handleOpen(undefined, {
      title: `工作中心二维码 · ${data.length} 个`,
      confirmText: '下载 Excel 标签',
      onConfirm: async () => {
        try {
          assertScope()
          const [{ default: writeExcelFile }, { default: saveAs }] = await Promise.all([
            import('write-excel-file/universal'),
            import('file-saver')
          ])
          assertScope()
          if (rows.value !== data) return false
          const canvases = labelsRef.value?.querySelectorAll('canvas')
          if (!canvases || canvases.length !== data.length) throw new Error('二维码未加载')
          const images = []
          for (const [index, canvas] of canvases.entries()) {
            const png = await new Promise<Blob | null>((resolve) =>
              canvas.toBlob(resolve, 'image/png')
            )
            assertScope()
            if (rows.value !== data) return false
            if (!png) throw new Error('二维码图片生成失败')
            images.push({
              content: png,
              contentType: png.type,
              width: 150,
              height: 150,
              dpi: 96,
              anchor: { row: index + 2, column: 3 }
            })
          }
          const workbook = await writeExcelFile(
            [
              ['工作中心', '名称', '二维码'],
              ...data.map((row) => [{ value: row.code, height: 122 }, row.name])
            ],
            {
              sheet: '工作中心二维码',
              columns: [{ width: 24 }, { width: 30 }, { width: 26 }],
              images
            }
          ).toBlob()
          assertScope()
          if (rows.value !== data) return false
          saveAs(workbook, '工作中心二维码.xlsx')
        } catch (error) {
          if (error instanceof TenantScopeChangedError || rows.value !== data) return false
          ElMessage.error('二维码导出失败，请重试')
          return false
        }
      }
    })
  }
  defineExpose({ handleOpen })
</script>
<style scoped lang="scss">
  .center-labels {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
    gap: 24px;

    &__item {
      display: flex;
      flex-direction: column;
      gap: 8px;
      align-items: center;
      min-width: 0;

      strong,
      span {
        max-width: 100%;
        overflow-wrap: anywhere;
      }

      span {
        color: var(--el-text-color-secondary);
      }
    }
  }
</style>
