// 备份健康状态机单测：覆盖全部等级与优先级（无数据 > 从未备份 > 权限中断 > 过期 > 未绑定 > 健康）。
import { describe, expect, it } from 'vitest'
import { BACKUP_STALE_MS, evaluateBackupHealth, type BackupHealthInput } from '../backupHealth'

const NOW = 1_800_000_000_000
const RECENT = NOW - 10 * 60_000 // 10 分钟前
const OLD = NOW - 3 * BACKUP_STALE_MS // 3 天前

function base(overrides: Partial<BackupHealthInput>): BackupHealthInput {
  return {
    now: NOW,
    hasAnyData: true,
    folderSupported: true,
    folderBound: false,
    folderPermissionGranted: false,
    ...overrides,
  }
}

describe('evaluateBackupHealth', () => {
  it('无学习数据时恒为 ok，不看绑定与备份状态', () => {
    const health = evaluateBackupHealth(base({ hasAnyData: false, lastBackupAt: undefined }))
    expect(health.level).toBe('ok')
    expect(health.title).toBe('暂无学习数据')
  })

  it('有数据但从未成功备份：无论是否绑定文件夹，均为 danger 并给导出建议', () => {
    const unbound = evaluateBackupHealth(base({ lastBackupAt: undefined }))
    expect(unbound.level).toBe('danger')
    expect(unbound.action).toContain('JSON 备份')

    const bound = evaluateBackupHealth(base({ lastBackupAt: undefined, folderBound: true, folderPermissionGranted: true }))
    expect(bound.level).toBe('danger')
    expect(bound.action).toContain('绑定本地文件夹')
  })

  it('不支持文件夹备份的浏览器：danger 文案不含「绑定文件夹」指引', () => {
    const health = evaluateBackupHealth(base({ lastBackupAt: undefined, folderSupported: false }))
    expect(health.level).toBe('danger')
    expect(health.action).toBe('立即导出一次 JSON 备份（当前浏览器不支持文件夹自动备份）')
  })

  it('绑定文件夹但权限失效：warn 优先于过期判定，给出重新授权动作', () => {
    const health = evaluateBackupHealth(
      base({ folderBound: true, folderPermissionGranted: false, lastBackupAt: OLD }),
    )
    expect(health.level).toBe('warn')
    expect(health.title).toBe('文件夹权限已失效')
    expect(health.action).toContain('重新授权')
  })

  it('绑定文件夹且备份超过 24h：warn「自动备份中断」', () => {
    const health = evaluateBackupHealth(base({ folderBound: true, folderPermissionGranted: true, lastBackupAt: OLD }))
    expect(health.level).toBe('warn')
    expect(health.title).toContain('24 小时')
    expect(health.detail).toContain('应用打开期间')
  })

  it('未绑定且手动导出已过期：warn「备份已过期」', () => {
    const health = evaluateBackupHealth(base({ lastBackupAt: OLD }))
    expect(health.level).toBe('warn')
    expect(health.title).toBe('备份已过期')
    expect(health.action).toContain('绑定本地文件夹')
  })

  it('备份新鲜但未绑定文件夹：warn「仅有手动备份」', () => {
    const health = evaluateBackupHealth(base({ lastBackupAt: RECENT }))
    expect(health.level).toBe('warn')
    expect(health.title).toBe('仅有手动备份')
  })

  it('绑定 + 已授权 + 24h 内成功备份：ok；自动保存失败与未持久化只进 detail', () => {
    const health = evaluateBackupHealth(
      base({
        folderBound: true,
        folderPermissionGranted: true,
        lastBackupAt: RECENT,
        lastAutoSaveStatus: 'error',
        lastAutoSaveDetail: '磁盘已满',
        persisted: false,
      }),
    )
    expect(health.level).toBe('ok')
    expect(health.detail).toContain('磁盘已满')
    expect(health.detail).toContain('持久化存储未授予')
    expect(health.action).toBeUndefined()
  })

  it('ok 基线无附加风险时 detail 不拼接多余内容', () => {
    const health = evaluateBackupHealth(base({ folderBound: true, folderPermissionGranted: true, lastBackupAt: RECENT, persisted: true }))
    expect(health.level).toBe('ok')
    expect(health.detail).not.toContain('；')
  })

  it('恰好 24h 边界：等于阈值不算过期（> 判定）', () => {
    const health = evaluateBackupHealth(base({ folderBound: true, folderPermissionGranted: true, lastBackupAt: NOW - BACKUP_STALE_MS }))
    expect(health.level).toBe('ok')
  })
})
