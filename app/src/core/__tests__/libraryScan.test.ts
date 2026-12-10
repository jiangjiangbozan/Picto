// 资料库扫描归类测试（文件名均为自造模式，与真实资料的目录命名同构）。
import { describe, expect, it } from 'vitest'
import { duplicateKey, resourceTitleOf, scanResources } from '../libraryScan'

/** 构造带 webkitRelativePath 的 File（jsdom File 支持 defineProperty 覆盖）。 */
function makeFile(name: string, relativePath: string, size = 1024, type = 'application/pdf'): File {
  const file = new File(['x'.repeat(Math.min(size, 4096))], name, { type })
  Object.defineProperty(file, 'webkitRelativePath', { value: relativePath })
  Object.defineProperty(file, 'size', { value: size })
  return file
}

describe('scanResources：册号识别', () => {
  it('从文件名提取 剑N / 真题N /【N】', () => {
    const [a, b, c] = scanResources([
      makeFile('【10】剑桥雅思真题10.pdf', '【10】剑桥雅思真题10.pdf'),
      makeFile('剑桥雅思真题19.pdf', '剑桥雅思真题19.pdf'),
      makeFile('真题12精讲.pdf', '目录/真题12精讲.pdf'),
    ])
    expect(a!.bookNo).toBe(10)
    expect(b!.bookNo).toBe(19)
    expect(c!.bookNo).toBe(12)
  })

  it('目录段优先于文件名（目录含更明确的册号）', () => {
    const [item] = scanResources([
      makeFile('剑桥雅思4听力解析.pdf', '剑10真题+解析/剑10解析/剑桥雅思4听力解析.pdf'),
    ])
    // 最内层目录「剑10解析」命中 10；文件名里的 4 不再覆盖。
    expect(item!.bookNo).toBe(10)
  })

  it('合集目录名「1-18」不会误取 1，继续看内层目录', () => {
    const [item] = scanResources([
      makeFile('Test1.Section1.mp3', '【01】剑桥雅思1-18(真题＋解析+音频)/剑12真题+解析/剑12音频/Test1.Section1.mp3', 2048, 'audio/mpeg'),
    ])
    expect(item!.bookNo).toBe(12)
  })

  it('识别不了的归未归类（bookNo null）', () => {
    const [item] = scanResources([makeFile('随便什么.pdf', 'download/随便什么.pdf')])
    expect(item!.bookNo).toBeNull()
    expect(item!.recognized).toBe(false)
  })
})

describe('scanResources：kind 与模块', () => {
  it('真题卷 vs 解析讲义', () => {
    const [exam, analysis] = scanResources([
      makeFile('【10】剑桥雅思真题10.pdf', '【10】剑桥雅思真题10.pdf'),
      makeFile('剑10 听力解析.pdf', '剑10真题+解析/剑10解析/剑10 听力解析.pdf'),
    ])
    expect(exam!.kind).toBe('exam-paper')
    expect(analysis!.kind).toBe('analysis')
    expect(analysis!.module).toBe('listening')
  })

  it('解析分模块：写作范文/口语辅导/阅读', () => {
    const [writing, speaking, reading] = scanResources([
      makeFile('剑桥雅思10写作范文.pdf', '剑10解析/剑桥雅思10写作范文.pdf'),
      makeFile('雅思口语Part2答题辅导-剑10.pdf', '剑10解析/雅思口语Part2答题辅导-剑10.pdf'),
      makeFile('剑10 阅读解析.pdf', '剑10解析/剑10 阅读解析.pdf'),
    ])
    expect(writing!.module).toBe('writing')
    expect(speaking!.module).toBe('speaking')
    expect(reading!.module).toBe('reading')
  })

  it('音频统一 listening，Test/Section 从文件名提取', () => {
    const [a, b] = scanResources([
      makeFile('Test1.Section1.mp3', 'x/Test1.Section1.mp3', 2048, 'audio/mpeg'),
      makeFile('Test 1 Part 1.mp3', 'x/Test 1 Part 1.mp3', 2048, 'audio/mpeg'),
    ])
    expect(a!.kind).toBe('audio')
    expect(a!.module).toBe('listening')
    expect(a!.testNo).toBe(1)
    expect(a!.sectionNo).toBe(1)
    expect(b!.sectionNo).toBe(1)
  })

  it('音频 Test/Section 可从目录段提取', () => {
    const [item] = scanResources([
      makeFile('Track01.mp3', '剑13音频/Test 2/Track01.mp3', 2048, 'audio/mpeg'),
    ])
    expect(item!.testNo).toBe(2)
  })

  it('不支持的类型标记未识别', () => {
    const [item] = scanResources([makeFile('readme.txt', 'x/readme.txt', 10, 'text/plain')])
    expect(item!.recognized).toBe(false)
  })
})

describe('duplicateKey / resourceTitleOf', () => {
  it('同册同名同大小为重复键，不同册不算重复', () => {
    const a = { bookNo: 10 as number | null, file: makeFile('x.pdf', 'x.pdf', 100) }
    const b = { bookNo: 10 as number | null, file: makeFile('x.pdf', 'x.pdf', 100) }
    const c = { bookNo: 11 as number | null, file: makeFile('x.pdf', 'x.pdf', 100) }
    expect(duplicateKey(a)).toBe(duplicateKey(b))
    expect(duplicateKey(a)).not.toBe(duplicateKey(c))
  })

  it('展示标题去扩展名', () => {
    const title = resourceTitleOf({
      file: makeFile('剑桥雅思真题19.pdf', '剑桥雅思真题19.pdf'),
      kind: 'exam-paper',
      testNo: null,
      sectionNo: null,
    })
    expect(title).toBe('剑桥雅思真题19')
  })
})
