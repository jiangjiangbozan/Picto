// 套题索引：只放列表页需要的轻量元信息，完整题目在对应 JSON 里按需动态加载（Vite 独立分包）。
// 新增套题时必须在 manifest 里登记，file 指向同目录下的 JSON 文件名。
// 版权红线：只允许登记自编示例或用户自行导入的合法题库，禁止登记《剑桥雅思真题》等版权内容。

export interface ExamPackSummary {
  paperId: string
  /** 同目录下的 JSON 文件名，供 import.meta.glob 定位。 */
  file: string
  title: string
  subtitle: string
  copyright: string
  listeningQuestions: number
  readingQuestions: number
  writingTasks: number
  speakingTasks: number
  /** 全套建议用时（分钟），仅用于列表页提示。 */
  totalMinutes: number
}

export const examPackManifest: ExamPackSummary[] = [
  {
    paperId: 'academic-sample-01',
    file: 'academic-sample-01.json',
    title: '学术类机考示例套题 01',
    subtitle: 'Listening 40 题 · Reading 40 题 · Writing 2 题 · Speaking 3 部分',
    copyright: 'Picto 自编示例套题，题目与文章均为原创虚构，仅参照雅思公开样题的题型与界面格式，不含任何受版权保护的真题内容。',
    listeningQuestions: 40,
    readingQuestions: 40,
    writingTasks: 2,
    speakingTasks: 8,
    totalMinutes: 165,
  },
]
