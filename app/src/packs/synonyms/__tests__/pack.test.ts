// 同义替换词包加载测试（真实数据）：三组文件合并、校验通过、总量与唯一性守口。
// 断言管道口径（general-agents 11.2），不断言逐条快照。
import { beforeAll, describe, expect, it } from 'vitest'
import { ensureSynonymPack, getSynonymGroups } from '../index'

describe('同义替换词包（真实数据）', () => {
  let groups: ReturnType<typeof getSynonymGroups>
  beforeAll(async () => {
    await ensureSynonymPack()
    groups = getSynonymGroups()
  })

  it('三个分组文件全部通过校验并合并，总量 120 组', () => {
    expect(groups.length).toBe(120)
  })

  it('id 全局唯一且格式为 syn-0001 起连续编号', () => {
    const ids = groups.map((group) => group.id)
    expect(new Set(ids).size).toBe(groups.length)
    expect(ids[0]).toBe('syn-0001')
    expect(ids[groups.length - 1]).toBe('syn-0120')
  })

  it('每个例句含 ___ 占位符，正确项与干扰项互不重复', () => {
    for (const group of groups) {
      expect(group.sentence.includes('___')).toBe(true)
      const candidates = [group.answer, ...group.distractors].map((item) => item.toLowerCase())
      expect(new Set(candidates).size).toBe(4)
    }
  })
})
