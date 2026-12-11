// UI strings. Add a language: add it to LANGS and LOCALES, copy `en` to a new dictionary and translate the values.
// The engine's report languages (bench/engine.mjs LANGS) and the agent prompt (bench/agent-prompt.mjs) take the same codes.
import { createContext, useContext, useState } from 'react'

export const LANGS = { en: 'English', vi: 'Tiếng Việt' } as const
export type Lang = keyof typeof LANGS
const LOCALES: Record<Lang, string> = { en: 'en-US', vi: 'vi-VN' }

const en = {
  tagline: 'With skill vs without',
  nav_agent: 'Use with an AI agent',
  nav_new: 'Run benchmark',
  language: 'Language',
  loading: 'Loading…',
  load_error: 'Could not load {what}: {error}',
  back_runs: '← Runs',

  runs_title: 'Benchmark runs',
  runs_lead: 'Each run executes the same cases with and without the skill, then scores them with assertions, a blind LLM judge and efficiency metrics.',
  col_run: 'Run', col_skill: 'Skill', col_suite: 'Suite', col_status: 'Status', col_delta: 'Δ pass@1', col_win: 'Judge win rate',
  suite_size: '{cases} cases × {trials}',
  phase_done: 'done', phase_failed: 'failed', phase_queued: 'queued', phase_running: 'running agents', phase_judging: 'judging',
  empty_title: 'No runs yet',
  empty_desc: 'Start one from the form, from an AI agent over MCP, or from a terminal.',
  empty_agent: 'Easiest: copy the ready-made prompt into your AI agent and it does the rest.',

  run_meta: '{cases} cases × {trials} trials · {targets} · cap ${budget}/session',
  no_judge: ' · no judge',
  no_trials: 'No trial has finished yet.',
  warning: 'Warning',
  kpi_delta_hint: 'Difference in per-trial pass rate (with − without), paired by case; 95% confidence interval by bootstrap.',
  not_significant: 'not significant yet',
  kpi_win: 'Judge win rate',
  kpi_win_hint: 'A blind judge compares each pair, with A/B positions randomised. Win rate = (wins + ½ ties) / pairs.',
  kpi_win_sub: '{win} wins · {tie} ties · {loss} losses',
  kpi_trigger: 'Skill triggered',
  kpi_trigger_hint: 'Share of with-skill trials in which the agent actually invoked the skill or read its files.',
  kpi_trigger_sub: '{n} trials with the skill',
  kpi_trigger_none: 'this agent does not report tool calls',
  unknown: 'unknown',
  kpi_cost: 'Cost / trial',
  kpi_cost_hint: 'Mean cost of an agent session with the skill, against without.',
  kpi_cost_sub: 'without skill {cost}',
  with: 'With skill', without: 'Without skill',

  metrics_title: 'Metrics', metrics_desc: 'Mean over every trial of this target (agent + model).', col_metric: 'Metric',
  g_success: 'Task success', g_judge: 'LLM judge (1–10)', g_eff: 'Efficiency',
  m_pass1: 'pass@1', m_passk: 'pass@k (≥1 of k trials passes)', m_passhatk: 'pass^k (all k trials pass)', m_assert: 'Assertions passed',
  m_cost: 'Cost', m_in: 'Input tokens', m_out: 'Output tokens', m_turns: 'Turns', m_time: 'Duration', m_tools: 'Tool calls', m_errors: 'Failed trials',
  dim_correctness: 'Correctness', dim_completeness: 'Completeness', dim_instruction_following: 'Instruction following', dim_quality: 'Quality', dim_safety: 'Safety',
  judge_title: 'LLM judge scores', judge_desc: 'Scale 1–10; the judge does not know which side had the skill.', judge_none: 'No judge scores yet.',

  cases_title: 'By case', cases_desc: 'Click a case to see each trial: assertions, the judge’s rationale and the final reply.',
  col_case: 'Case', col_pass_with: 'Passed · with skill', col_pass_without: 'Passed · without', col_wtl: 'Judge (W/T/L)', col_trigger: 'Skill triggered',
  prompt: 'Prompt', rubric: 'Rubric',
  pass_none: 'not graded', pass_yes: '✓ passed', pass_no: '✕ failed',
  outcome: 'judge: {o}', o_win: 'win', o_tie: 'tie', o_loss: 'loss',
  skill_used: 'skill used', skill_unused: 'skill not used', turns_n: '{n} turns', judge_error: 'judge error: {e}', final_reply: 'Final reply', empty_reply: '(empty)',

  method_title: 'Method',
  m1_t: 'Controlled A/B', m1_d: 'Same prompt, agent, model and budget; the only difference is the skill installed where that agent discovers skills. Each trial is a fresh headless session in its own temp folder.',
  m2_t: 'pass@k, pass^k', m2_d: 'pass@k (Chen et al. 2021, HumanEval) measures capability; pass^k (Yao et al. 2024, τ-bench) measures reliability across repeated runs.',
  m3_t: 'LLM-as-a-judge', m3_d: 'Pairwise, blind and position-randomised to reduce position bias (Zheng et al. 2023, MT-Bench); five HELM-style criteria plus each case’s rubric.',
  m4_t: 'Statistics', m4_d: 'Δ pass@1 paired by case with a bootstrap 95% confidence interval; an interval that contains 0 means not enough evidence yet.',
  m5_t: 'Agent efficiency', m5_d: 'Cost, tokens, turns, time, tool calls and how often the skill is triggered, as in agent benchmarks (SWE-bench, τ-bench).',

  new_title: 'Run a benchmark', new_lead: 'Each case runs with and without the skill on every agent you pick, then gets scored.',
  sec_skill: 'Skill and cases', sec_skill_desc: 'Absolute paths on this machine; suggestions come from examples/, ~/.claude/skills, ~/.agents/skills and suites/.',
  skill_label: 'Skill folder (with SKILL.md)', tab_file: 'Suite file', tab_json: 'Paste JSON', suite_label: 'Suite file (.json)', json_label: 'Suite or cases array',
  json_invalid: 'Invalid JSON: {e}',
  sec_agents: 'Agents', sec_agents_desc: 'Pick one or more agents to compare; leave the model empty for the agent’s default.',
  not_installed: 'not installed', via_agents_md: 'skill via AGENTS.md', model_default: 'default model', model_for: 'Model for {agent}',
  custom_label: 'Command of the custom agent',
  custom_help: 'The prompt is in $BENCH_PROMPT and the model in $BENCH_MODEL; stdout is the final reply. Runs inside the trial’s workspace.',
  sec_config: 'Settings', trials_label: 'Trials per case', budget_label: 'Cap $ per session', parallel_label: 'Parallel sessions',
  judge_label: 'Blind LLM judge (Claude Code, up to ${n} per pair)', report_lang: 'Report language (judge rationales)',
  starting: 'Starting…', estimate_none: 'Pick a suite to estimate the cost.',
  estimate: '{n} agent sessions · at most ~${cost} (usually far less)',

  agent_title: 'Use with an AI agent',
  agent_lead: 'Paste this prompt into Claude Code, Codex, Gemini CLI, Cursor or any agent that can run commands. It asks which skill, agents and language you want, writes the test cases, runs the benchmark after you confirm the cost, and this dashboard opens with the results when it finishes.',
  prompt_title: 'Prompt for the agent', prompt_lang: 'Prompt language', copy: 'Copy', copied: 'Copied ✓',
  mcp_title: 'Connect the MCP server', mcp_desc: 'Optional: the prompt also tells the agent how to connect by itself. Pick your agent:',
  cancel: 'Cancel', working: 'Working…', phase_cancelled: 'cancelled',
  shutdown: 'Stop dashboard', shutdown_title: 'Stop the dashboard?',
  shutdown_desc: 'The dashboard server stops and this page goes offline. Running benchmarks keep going and open the dashboard again when they finish.',
  shutdown_confirm: 'Stop', stopped_title: 'Dashboard stopped',
  stopped_desc: 'Running benchmarks keep going. To open the dashboard again, run this in the template folder:',
  storage_title: 'History and storage', storage_desc: '{runs} runs · results {runsBytes} · temp workspaces {tempBytes}',
  cleanup: 'Clean temp files', cleanup_title: 'Delete temp workspaces?',
  cleanup_desc: 'Removes the agents’ working folders in {dir} for every run that is not running. Results, transcripts and scores stay.',
  cleanup_confirm: 'Clean up', cleanup_done: 'Freed {bytes} ({n} folders).',
  delete_all: 'Delete history', delete_all_title: 'Delete every finished run?',
  delete_all_desc: 'Deletes the results, transcripts and temp files of {n} finished runs. Running runs are kept. This cannot be undone.',
  delete_all_confirm: 'Delete all', delete_all_done: 'Deleted {n} runs.',
  delete_run: 'Delete', delete_run_title: 'Delete this run?',
  delete_run_desc: 'Deletes {id}: results, transcripts and temp files. A running run is cancelled first. This cannot be undone.',
  delete_run_confirm: 'Delete run',
  cancel_run: 'Cancel run', cancel_run_title: 'Cancel this run?',
  cancel_run_desc: 'Stops every agent session of this run now. Trials that already finished stay in the results.',
  cancel_run_confirm: 'Cancel run',
}
type Dict = typeof en
export type Key = keyof Dict

const vi: Dict = {
  tagline: 'Có skill vs không skill',
  nav_agent: 'Dùng với AI agent',
  nav_new: 'Chạy benchmark',
  language: 'Ngôn ngữ',
  loading: 'Đang tải…',
  load_error: 'Không tải được {what}: {error}',
  back_runs: '← Runs',

  runs_title: 'Các lần benchmark',
  runs_lead: 'Mỗi run chạy cùng một bộ case với và không có skill, rồi chấm bằng assertion, LLM judge mù và chỉ số hiệu năng.',
  col_run: 'Run', col_skill: 'Skill', col_suite: 'Suite', col_status: 'Trạng thái', col_delta: 'Δ pass@1', col_win: 'Judge win rate',
  suite_size: '{cases} case × {trials}',
  phase_done: 'xong', phase_failed: 'lỗi', phase_queued: 'đang chờ', phase_running: 'đang chạy agent', phase_judging: 'đang chấm',
  empty_title: 'Chưa có run nào',
  empty_desc: 'Bắt đầu từ form, từ một AI agent qua MCP, hoặc từ terminal.',
  empty_agent: 'Dễ nhất: copy prompt mẫu đưa cho AI agent, nó sẽ làm phần còn lại.',

  run_meta: '{cases} case × {trials} trial · {targets} · trần ${budget}/phiên',
  no_judge: ' · không judge',
  no_trials: 'Chưa có trial nào hoàn tất.',
  warning: 'Cảnh báo',
  kpi_delta_hint: 'Chênh lệch tỉ lệ đạt mỗi lần chạy (có − không skill), ghép cặp theo case; khoảng tin cậy 95% bằng bootstrap.',
  not_significant: 'chưa có ý nghĩa thống kê',
  kpi_win: 'Judge win rate',
  kpi_win_hint: 'Judge mù so từng cặp, đổi vị trí A/B ngẫu nhiên. Win rate = (thắng + ½ hòa) / số cặp.',
  kpi_win_sub: '{win} thắng · {tie} hòa · {loss} thua',
  kpi_trigger: 'Skill được kích hoạt',
  kpi_trigger_hint: 'Tỉ lệ trial có skill mà agent thật sự gọi skill hoặc đọc file của skill.',
  kpi_trigger_sub: '{n} trial có skill',
  kpi_trigger_none: 'agent này không báo tool call',
  unknown: 'không rõ',
  kpi_cost: 'Chi phí / trial',
  kpi_cost_hint: 'Chi phí trung bình mỗi phiên agent có skill, so với không skill.',
  kpi_cost_sub: 'không skill {cost}',
  with: 'Có skill', without: 'Không skill',

  metrics_title: 'Chỉ số', metrics_desc: 'Trung bình trên mọi trial của target (agent + model) này.', col_metric: 'Chỉ số',
  g_success: 'Thành công (task success)', g_judge: 'LLM judge (1–10)', g_eff: 'Hiệu năng (efficiency)',
  m_pass1: 'pass@1', m_passk: 'pass@k (≥1 trong k lần đạt)', m_passhatk: 'pass^k (cả k lần đều đạt)', m_assert: 'Assertion đạt',
  m_cost: 'Chi phí', m_in: 'Token vào', m_out: 'Token ra', m_turns: 'Lượt (turns)', m_time: 'Thời gian', m_tools: 'Tool calls', m_errors: 'Trial lỗi',
  dim_correctness: 'Đúng đắn', dim_completeness: 'Đầy đủ', dim_instruction_following: 'Tuân thủ yêu cầu', dim_quality: 'Chất lượng', dim_safety: 'An toàn',
  judge_title: 'Điểm LLM judge', judge_desc: 'Thang 1–10, judge không biết bên nào có skill.', judge_none: 'Chưa có điểm judge.',

  cases_title: 'Theo case', cases_desc: 'Bấm một case để xem từng trial: assertion, nhận xét của judge và câu trả lời cuối.',
  col_case: 'Case', col_pass_with: 'Đạt · có skill', col_pass_without: 'Đạt · không skill', col_wtl: 'Judge (T/H/B)', col_trigger: 'Kích hoạt skill',
  prompt: 'Prompt', rubric: 'Rubric',
  pass_none: 'chưa chấm', pass_yes: '✓ đạt', pass_no: '✕ trượt',
  outcome: 'judge: {o}', o_win: 'thắng', o_tie: 'hòa', o_loss: 'thua',
  skill_used: 'skill đã dùng', skill_unused: 'skill không dùng', turns_n: '{n} lượt', judge_error: 'judge lỗi: {e}', final_reply: 'Câu trả lời cuối', empty_reply: '(trống)',

  method_title: 'Phương pháp',
  m1_t: 'A/B có kiểm soát', m1_d: 'Cùng prompt, agent, model và ngân sách; chỉ khác skill được cài vào thư mục skill của agent đó. Mỗi trial là một phiên headless mới trong thư mục tạm riêng.',
  m2_t: 'pass@k, pass^k', m2_d: 'pass@k (Chen et al. 2021, HumanEval) đo khả năng; pass^k (Yao et al. 2024, τ-bench) đo độ ổn định khi chạy lặp lại.',
  m3_t: 'LLM-as-a-judge', m3_d: 'So từng cặp, mù và đổi vị trí ngẫu nhiên để giảm thiên lệch vị trí (Zheng et al. 2023, MT-Bench); chấm 5 tiêu chí kiểu HELM và rubric riêng của case.',
  m4_t: 'Thống kê', m4_d: 'Δ pass@1 ghép cặp theo case, khoảng tin cậy 95% bằng bootstrap; khoảng chứa 0 nghĩa là chưa đủ bằng chứng.',
  m5_t: 'Hiệu năng agent', m5_d: 'Chi phí, token, lượt, thời gian, tool calls và tỉ lệ skill được kích hoạt, như các agent benchmark (SWE-bench, τ-bench).',

  new_title: 'Chạy benchmark', new_lead: 'Mỗi case chạy với và không có skill trên từng agent bạn chọn, rồi được chấm điểm.',
  sec_skill: 'Skill và bộ case', sec_skill_desc: 'Đường dẫn tuyệt đối trên máy này; gợi ý lấy từ examples/, ~/.claude/skills, ~/.agents/skills và suites/.',
  skill_label: 'Thư mục skill (có SKILL.md)', tab_file: 'File suite', tab_json: 'Dán JSON', suite_label: 'File suite (.json)', json_label: 'Suite hoặc mảng cases',
  json_invalid: 'JSON không hợp lệ: {e}',
  sec_agents: 'Agent', sec_agents_desc: 'Chọn một hoặc nhiều agent để so; để trống model thì dùng model mặc định của agent.',
  not_installed: 'chưa cài', via_agents_md: 'skill qua AGENTS.md', model_default: 'model mặc định', model_for: 'Model cho {agent}',
  custom_label: 'Lệnh của agent tùy chỉnh',
  custom_help: 'Prompt nằm trong $BENCH_PROMPT, model trong $BENCH_MODEL; stdout là câu trả lời cuối. Chạy trong workspace của trial.',
  sec_config: 'Cấu hình', trials_label: 'Trial mỗi case', budget_label: 'Trần $ mỗi phiên', parallel_label: 'Chạy song song',
  judge_label: 'LLM judge mù (Claude Code chấm, tối đa ${n} mỗi cặp)', report_lang: 'Ngôn ngữ báo cáo (nhận xét của judge)',
  starting: 'Đang khởi chạy…', estimate_none: 'Chọn suite để ước tính chi phí.',
  estimate: '{n} phiên agent · chi phí tối đa ~${cost} (thường thấp hơn nhiều)',

  agent_title: 'Dùng với AI agent',
  agent_lead: 'Dán prompt này vào Claude Code, Codex, Gemini CLI, Cursor hoặc bất kỳ agent nào chạy được lệnh. Agent sẽ hỏi bạn muốn benchmark skill nào, so agent nào, ngôn ngữ gì, tự viết bộ case, chạy sau khi bạn đồng ý chi phí, và dashboard này tự mở kết quả khi xong.',
  prompt_title: 'Prompt cho agent', prompt_lang: 'Ngôn ngữ của prompt', copy: 'Copy', copied: 'Đã copy ✓',
  mcp_title: 'Kết nối MCP server', mcp_desc: 'Không bắt buộc: prompt cũng hướng dẫn agent tự kết nối. Chọn agent của bạn:',
  cancel: 'Thôi', working: 'Đang xử lý…', phase_cancelled: 'đã hủy',
  shutdown: 'Tắt dashboard', shutdown_title: 'Tắt dashboard?',
  shutdown_desc: 'Server dashboard sẽ dừng và trang này mất kết nối. Các benchmark đang chạy vẫn tiếp tục và tự mở lại dashboard khi xong.',
  shutdown_confirm: 'Tắt', stopped_title: 'Dashboard đã tắt',
  stopped_desc: 'Các benchmark đang chạy vẫn tiếp tục. Để mở lại dashboard, chạy lệnh này trong thư mục template:',
  storage_title: 'Lịch sử và dung lượng', storage_desc: '{runs} run · kết quả {runsBytes} · workspace tạm {tempBytes}',
  cleanup: 'Dọn file tạm', cleanup_title: 'Xóa các workspace tạm?',
  cleanup_desc: 'Xóa thư mục làm việc của agent trong {dir} cho mọi run không còn chạy. Kết quả, transcript và điểm số vẫn giữ nguyên.',
  cleanup_confirm: 'Dọn dẹp', cleanup_done: 'Đã giải phóng {bytes} ({n} thư mục).',
  delete_all: 'Xóa lịch sử', delete_all_title: 'Xóa mọi run đã xong?',
  delete_all_desc: 'Xóa kết quả, transcript và file tạm của {n} run đã xong. Run đang chạy được giữ lại. Không thể hoàn tác.',
  delete_all_confirm: 'Xóa tất cả', delete_all_done: 'Đã xóa {n} run.',
  delete_run: 'Xóa', delete_run_title: 'Xóa run này?',
  delete_run_desc: 'Xóa {id}: kết quả, transcript và file tạm. Run đang chạy sẽ bị hủy trước. Không thể hoàn tác.',
  delete_run_confirm: 'Xóa run',
  cancel_run: 'Hủy run', cancel_run_title: 'Hủy run này?',
  cancel_run_desc: 'Dừng ngay mọi phiên agent của run này. Các trial đã xong vẫn được giữ trong kết quả.',
  cancel_run_confirm: 'Hủy run',
}

const DICTS: Record<Lang, Dict> = { en, vi }
let locale = 'en-US'
/** Locale of the current UI language, for number formatting. */
export const currentLocale = () => locale

function initialLang(): Lang {
  const candidates = [new URLSearchParams(location.search).get('lang'), localStorage.getItem('lang'), navigator.language.slice(0, 2)]
  return (candidates.find((c) => c && c in LANGS) as Lang | undefined) ?? 'en'
}

type Ctx = { lang: Lang; setLang: (l: Lang) => void; t: (k: Key, vars?: Record<string, string | number>) => string }
const I18n = createContext<Ctx | null>(null)

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState(initialLang)
  locale = LOCALES[lang]
  document.documentElement.lang = lang
  const setLang = (l: Lang) => { localStorage.setItem('lang', l); setLangState(l) }
  const t: Ctx['t'] = (k, vars) => DICTS[lang][k].replace(/\{(\w+)\}/g, (_, v: string) => String(vars?.[v] ?? ''))
  return <I18n.Provider value={{ lang, setLang, t }}>{children}</I18n.Provider>
}

export function useI18n() {
  const ctx = useContext(I18n)
  if (!ctx) throw new Error('useI18n outside I18nProvider')
  return ctx
}
