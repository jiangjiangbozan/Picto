// 本地文件夹备份纯函数测试：文件命名、识别与保留策略。
import { describe, expect, it } from 'vitest'
import {
  BACKUP_FILE_PREFIX,
  buildBackupFileName,
  isHistoryBackupFile,
  LATEST_FILE_NAME,
  pickFilesToDelete,
} from '@/core/folderBackup'

describe('buildBackupFileName', () => {
  it('生成时间戳文件名，按名称排序即按时间排序', () => {
    const early = buildBackupFileName(new Date(2026, 0, 2, 9, 5, 30).getTime())
    const late = buildBackupFileName(new Date(2026, 1, 3, 10, 6, 31).getTime())
    expect(early).toBe('picto-backup-20260102-090530.json')
    expect(late).toBe('picto-backup-20260203-100631.json')
    expect([late, early].sort()).toEqual([early, late])
  })
})

describe('isHistoryBackupFile', () => {
  it('只识别本应用的时间戳备份文件，latest 与无关文件不算', () => {
    expect(isHistoryBackupFile('picto-backup-20260102-090530.json')).toBe(true)
    expect(isHistoryBackupFile(LATEST_FILE_NAME)).toBe(false)
    expect(isHistoryBackupFile('picto-backup-latest.json')).toBe(false)
    expect(isHistoryBackupFile('其他文件.json')).toBe(false)
    expect(isHistoryBackupFile('picto-backup-20260102-090530.txt')).toBe(false)
  })
})

describe('pickFilesToDelete', () => {
  it('超过保留数时删除最旧的，保留最新 keep 个', () => {
    const names = [
      'picto-backup-20260101-000000.json',
      'picto-backup-20260102-000000.json',
      'picto-backup-20260103-000000.json',
      'picto-backup-20260104-000000.json',
    ]
    expect(pickFilesToDelete(names, 2)).toEqual([
      'picto-backup-20260101-000000.json',
      'picto-backup-20260102-000000.json',
    ])
  })

  it('未超过保留数不删除；无关文件不参与', () => {
    const names = ['picto-backup-20260101-000000.json', '笔记.txt', `${BACKUP_FILE_PREFIX}latest.json`]
    expect(pickFilesToDelete(names, 10)).toEqual([])
  })

  it('空列表返回空', () => {
    expect(pickFilesToDelete([], 10)).toEqual([])
  })
})
