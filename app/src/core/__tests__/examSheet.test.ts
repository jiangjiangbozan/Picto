// 题库表格转换测试：分组、自动编号、别名识别、答案归一化与错误提示。
import { describe, expect, it } from 'vitest'
import { EXAM_SHEET_HEADERS, EXAM_SHEET_SAMPLE, parseExamSheet } from '@/core/examSheet'
import { parseExamPaper } from '@/packs/exam'

describe('题库表格转套题', () => {
  it('按分项、文章、题组分组，题号留空时自动连续编号', () => {
    const result = parseExamSheet([
      ['套题标题', '分项', '文章ID', '文章标题', '文章正文', '题组ID', '题号', '题型', '题干', '选项', '答案'],
      ['测试套题', '阅读', 'p1', 'Passage 1', '第一段|第二段', 'q1', '', '单选', '主旨是什么？', 'A. 甲|B. 乙', 'B'],
      ['', '', '', '', '', '', '', '填空', 'The town relied on ______.', '', 'river trade'],
    ])

    expect(result.paper.title).toBe('测试套题')
    expect(result.stats).toMatchObject({ sections: 1, passages: 1, parts: 1, questions: 2 })
    const section = result.paper.sections[0]!
    expect(section.module).toBe('reading')
    expect(section.durationSeconds).toBe(60 * 60)
    expect(section.passages[0]!.paragraphs).toEqual(['第一段', '第二段'])
    expect(section.parts[0]!.passageId).toBe('p1')
    expect(section.parts[0]!.questions.map((item) => item.number)).toEqual([1, 2])
    expect(section.parts[0]!.questions[0]!.options).toEqual(['A. 甲', 'B. 乙'])
  })

  it('列顺序可以打乱，中英文别名都能识别', () => {
    const result = parseExamSheet([
      ['题干', '答案', 'module', 'kind', 'number'],
      ['The capital is ______.', 'Paris', 'Reading', 'fill-blank', '7'],
    ])

    const question = result.paper.sections[0]!.parts[0]!.questions[0]!
    expect(question.prompt).toBe('The capital is ______.')
    expect(question.answer).toEqual(['Paris'])
    expect(question.number).toBe(7)
  })

  it('判断题答案归一化：NG 转 NOT GIVEN、T 转 TRUE', () => {
    const result = parseExamSheet([
      ['分项', '题干', '题型', '答案'],
      ['阅读', 'Statement one', '判断', 'NG'],
      ['', 'Statement two', '判断', 'T'],
      ['', 'Statement three', '是非', 'NO'],
    ])

    const questions = result.paper.sections[0]!.parts[0]!.questions
    expect(questions[0]!.answer).toEqual(['NOT GIVEN'])
    expect(questions[1]!.answer).toEqual(['TRUE'])
    expect(questions[2]!.answer).toEqual(['NO'])
    expect(questions[2]!.kind).toBe('yes-no-not-given')
  })

  it('题组共享选项写进题组，题型留空时推断为匹配题', () => {
    const result = parseExamSheet([
      ['分项', '题组ID', '题组选项', '题干', '答案'],
      ['阅读', 'q1', 'i. 甲|ii. 乙', 'Match paragraph 1', 'ii'],
    ])

    const part = result.paper.sections[0]!.parts[0]!
    expect(part.options).toEqual(['i. 甲', 'ii. 乙'])
    expect(part.questions[0]!.kind).toBe('matching')
    expect(part.questions[0]!.answer).toEqual(['ii'])
  })

  it('分项时长各记各的，不会被另一分项覆盖', () => {
    const result = parseExamSheet([
      ['分项', '题组ID', '题干', '答案', '限时分钟'],
      ['听力', 'l1', 'Name: ______', 'Tom', '20'],
      ['阅读', 'r1', 'Answer: ______', 'x', '60'],
    ])

    expect(result.paper.sections[0]!.durationSeconds).toBe(20 * 60)
    expect(result.paper.sections[1]!.durationSeconds).toBe(60 * 60)
  })

  it('写作题保留最低字数与要点', () => {
    const result = parseExamSheet([
      ['分项', '题干', '题型', '最低字数', '要点'],
      ['写作', 'Write an essay about cities.', '写作', '250', '观点一|观点二'],
    ])

    const question = result.paper.sections[0]!.parts[0]!.questions[0]!
    expect(question.kind).toBe('essay')
    expect(question.minWords).toBe(250)
    expect(question.bullets).toEqual(['观点一', '观点二'])
    expect(question.answer).toBeUndefined()
  })

  it('套题 ID 留空时自动生成合法 id', () => {
    const result = parseExamSheet([['分项', '题干', '答案'], ['阅读', 'Q ______', 'a']], { now: 1700000000000 })
    expect(result.paper.paperId).toBe('imported-1700000000000')
  })

  it('缺少分项列时给出明确提示', () => {
    expect(() => parseExamSheet([['题干', '答案'], ['Q', 'a']])).toThrow('缺少「分项」列')
  })

  it('缺少题干列时给出明确提示', () => {
    expect(() => parseExamSheet([['分项', '答案'], ['阅读', 'a']])).toThrow('缺少「题干」列')
  })

  it('有分项但题干为空时报出行号', () => {
    expect(() =>
      parseExamSheet([
        ['分项', '题干', '答案'],
        ['阅读', '', ''],
        ['阅读', 'Q', 'a'],
      ]),
    ).toThrow('第 2 行：题干不能为空')
  })

  it('分项无法识别时报出行号与可选值', () => {
    expect(() => parseExamSheet([['分项', '题干', '答案'], ['数理化', 'Q', 'a']])).toThrow('第 2 行：分项「数理化」无法识别')
  })

  it('阅读题组没挂文章时给出警告但不阻断', () => {
    const result = parseExamSheet([['分项', '题干', '答案'], ['阅读', 'Q ______', 'a']])
    expect(result.warnings.some((item) => item.includes('没有引用文章'))).toBe(true)
  })

  it('空行与注释行会被跳过', () => {
    const result = parseExamSheet([
      ['分项', '题干', '答案'],
      ['', '', ''],
      ['阅读', '# 下面是题目', ''],
      ['阅读', 'Q ______', 'a'],
    ])
    expect(result.stats.questions).toBe(1)
  })
})

describe('模板自洽', () => {
  it('模板的表头与示例行能被自己的解析器和套题校验一起吃下', () => {
    const rows = [EXAM_SHEET_HEADERS.map((item) => item.label), ...EXAM_SHEET_SAMPLE]
    const result = parseExamSheet(rows)
    expect(result.stats.questions).toBe(2)
    expect(result.paper.sections[0]?.module).toBe('reading')
    expect(result.paper.sections[0]?.passages[0]?.title).toBe('The River Town')

    // 模板示例必须能通过导入时同一套边界校验，否则用户下载的模板一导入就报错。
    const paper = parseExamPaper(result.paper)
    expect(paper.sections[0]?.parts[0]?.questions).toHaveLength(2)
  })
})
