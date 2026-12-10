// 划线取词（机考阅读与 PDF 阅读器共用）：把「选中文本 → 查词包/词书 → 加入生词本」
// 从页面里抽出来，避免两个阅读入口各写一套浮层与异常提示。
import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import type { Entry } from '@/models/word-pack'
import { matchEntryByLemma } from '@/core/notebook'
import { allEntries } from '@/services/entryCatalog'
import { notebookService } from '@/services/notebookService'
import { ensurePack } from '@/packs/environment-60'

export interface SelectionLookup {
  text: string
  entry?: Entry
}

/** 选区长度上限：超过视为整段选中，不弹词卡，避免把整篇文章当单词查。 */
const MAX_SELECTION_LENGTH = 40

export function useTextSelectionLookup() {
  const lookup = ref<SelectionLookup | null>(null)
  const busy = ref(false)

  /** 读取当前选区并查词；词包未收录也保留原文，允许加入生词本。 */
  async function lookupSelection(): Promise<void> {
    const selected = (window.getSelection()?.toString() ?? '').replace(/\s+/g, ' ').trim()
    if (selected.length === 0 || selected.length > MAX_SELECTION_LENGTH) return
    try {
      await ensurePack()
    } catch (error) {
      ElMessage.error(`词包加载失败，暂不能查词：${error instanceof Error ? error.message : String(error)}`)
      return
    }
    const entry = matchEntryByLemma(allEntries(), selected)
    lookup.value = { text: selected, ...(entry === undefined ? {} : { entry }) }
  }

  /** 加入生词本；失败不关闭浮层，用户可重试。 */
  async function addLookupToNotebook(): Promise<void> {
    const current = lookup.value
    if (!current || busy.value) return
    busy.value = true
    try {
      await notebookService.add({ originalText: current.text, source: 'reading' })
      lookup.value = null
      ElMessage.success('已加入生词本')
    } catch (error) {
      ElMessage.error(error instanceof Error ? error.message : '加入生词本失败')
    } finally {
      busy.value = false
    }
  }

  function closeLookup(): void {
    lookup.value = null
  }

  return { lookup, busy, lookupSelection, addLookupToNotebook, closeLookup }
}
