// 备份健康（纯函数）：回答「当前学习数据离丢数据有多远」。
// 需求背景：数据只存浏览器 IndexedDB，可被「清除浏览数据」一键删除，也可能被浏览器自动回收；
// 备份兜底有三层（JSON 手动导出、文件夹自动备份、媒体包），但都依赖用户主动行为。
// 这里把「绑定状态 + 最近成功备份时间 + 持久化授权」收敛成一个可展示的健康等级与建议动作，
// 让非技术用户一眼知道要不要处理。只做判定，不读写任何外部状态。
import { DAY_MS } from '@/core/srs'

export type BackupHealthLevel = 'ok' | 'warn' | 'danger'

export interface BackupHealthInput {
  /** 当前时刻（UTC 毫秒）。 */
  now: number
  /** 库里是否存在学习数据（卡片/生词本/作答/录音/资料任一非空）。 */
  hasAnyData: boolean
  /** 浏览器是否支持 File System Access API（文件夹备份的前提）。 */
  folderSupported: boolean
  /** 是否已绑定本地文件夹。 */
  folderBound: boolean
  /** 绑定文件夹的权限是否为 granted。 */
  folderPermissionGranted: boolean
  /** 最近一次「成功」备份的时刻（文件夹自动保存 ok 或手动导出，取较新者）；从未成功备份为 undefined。 */
  lastBackupAt?: number
  /** 最近一次自动保存的状态（可能失败但仍有更早的成功备份）。 */
  lastAutoSaveStatus?: 'ok' | 'error' | 'permission'
  lastAutoSaveDetail?: string
  /** 最近一次媒体备份包导出时刻；录音/配图无法从 JSON 备份恢复，缺失时提示风险。 */
  lastMediaExportAt?: number
  /** 本机不可重建的媒体条数（口语录音 + 练习录音 + 配图），0 表示无需媒体包。 */
  irreplaceableMediaCount?: number
  /** 持久化存储是否已授予（undefined = 不支持或未探测）。 */
  persisted?: boolean
}

export interface BackupHealth {
  level: BackupHealthLevel
  /** 状态标题（一句话）。 */
  title: string
  /** 现状说明（可含多条，用「；」连接）。 */
  detail: string
  /** 建议动作文案；无建议时为 undefined。 */
  action?: string
}

/** 成功备份的新鲜度阈值：24 小时内视为「备份链在运转」。 */
export const BACKUP_STALE_MS = DAY_MS

/**
 * 备份健康判定。判定优先级：无数据 → 从未备份（danger）→ 权限中断（warn）→ 备份过期（warn）→
 * 未绑定文件夹（warn）→ 健康（ok）。持久化未授予与自动保存失败只进 detail，不独立降级——
 * 它们是风险放大器而非丢数据的主通道。
 */
export function evaluateBackupHealth(input: BackupHealthInput): BackupHealth {
  if (!input.hasAnyData) {
    return {
      level: 'ok',
      title: '暂无学习数据',
      detail: '还没有需要保护的学习记录；开始学习后这里会展示备份状态。',
    }
  }

  const notes: string[] = []
  const stale = input.lastBackupAt === undefined || input.now - input.lastBackupAt > BACKUP_STALE_MS

  // 从未成功备份是最危险的状态：浏览器一清数据就全没了。
  if (input.lastBackupAt === undefined) {
    return {
      level: 'danger',
      title: '从未备份过',
      detail: '学习数据只保存在浏览器里，清空浏览数据或磁盘回收都会导致全部丢失。',
      action: input.folderSupported
        ? '立即导出一次 JSON 备份，并绑定本地文件夹开启自动备份'
        : '立即导出一次 JSON 备份（当前浏览器不支持文件夹自动备份）',
    }
  }

  // 权限中断：绑定了文件夹但当前无权限，自动备份此刻必然失败，最优先提示。
  if (input.folderBound && !input.folderPermissionGranted) {
    return {
      level: 'warn',
      title: '文件夹权限已失效',
      detail: `已绑定自动备份文件夹，但当前权限不是「已授予」，自动保存无法执行；上次成功备份在 ${formatAt(input.lastBackupAt)}。`,
      action: '重新授权备份文件夹（点击下方「重新授权」按钮）',
    }
  }

  // 备份过期：绑定但 24h 没写成（应用没打开/间隔过长），或手动导出已过期。
  if (stale) {
    if (input.folderBound) {
      return {
        level: 'warn',
        title: '自动备份已超过 24 小时未执行',
        detail: `上次成功备份在 ${formatAt(input.lastBackupAt)}；文件夹备份只在应用打开期间执行，关机或关页面的时间不会写入。`,
        action: '让应用保持打开一会儿完成自动备份，或点「立即备份」',
      }
    }
    return {
      level: 'warn',
      title: '备份已过期',
      detail: `上次手动导出在 ${formatAt(input.lastBackupAt)}，之后没有新的备份。`,
      action: '导出一次 JSON 备份，并建议绑定本地文件夹开启自动备份',
    }
  }

  // 新鲜但从未绑定文件夹：手动导出全靠自觉，仍建议开启自动备份。
  if (!input.folderBound) {
    return {
      level: 'warn',
      title: '仅有手动备份',
      detail: `上次导出在 ${formatAt(input.lastBackupAt)}，尚未绑定自动备份文件夹；忘记导出就会回到「从未备份」状态。`,
      action: input.folderSupported ? '绑定本地文件夹开启自动备份' : undefined,
    }
  }

  // 基线健康：继续追加风险放大器提示。
  if (input.lastAutoSaveStatus === 'error' || input.lastAutoSaveStatus === 'permission') {
    notes.push(
      `最近一次自动保存未成功（${input.lastAutoSaveStatus === 'permission' ? '权限未授权' : input.lastAutoSaveDetail ?? '失败'}），已回退到上一次成功备份`,
    )
  }
  if (input.persisted === false) {
    notes.push('持久化存储未授予，磁盘紧张时浏览器可能自动回收本站数据')
  }
  // 媒体提示：录音与配图不在 JSON 备份里，只走媒体包；从未导出且存在不可重建媒体时明确提醒。
  if ((input.irreplaceableMediaCount ?? 0) > 0 && input.lastMediaExportAt === undefined) {
    notes.push(`本机有 ${input.irreplaceableMediaCount} 条录音/配图无法从 JSON 备份恢复，建议导出一次媒体备份包`)
  }

  return {
    level: 'ok',
    title: '备份正常',
    detail: `上次成功备份在 ${formatAt(input.lastBackupAt)}${notes.length ? `；${notes.join('；')}` : ''}。`,
  }
}

function formatAt(at: number): string {
  const date = new Date(at)
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}
