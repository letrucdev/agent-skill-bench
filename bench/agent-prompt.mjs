// The prompt a user gives an AI agent so it operates Skill Bench for them. Shared by the dashboard (copy button) and
// the MCP server (prompt "skill-bench-assistant"); no Node imports, so the browser bundle can use it too.
import { RUN_DEFAULTS, SUITE_SIZE } from './shared.mjs';

const { trials, budgetUsd } = RUN_DEFAULTS;
const cases = `${SUITE_SIZE.min}-${SUITE_SIZE.max}`;

const TEXT = {
  en: (root) => `You are my assistant for Skill Bench (${root}). It measures whether an agent skill (a folder with SKILL.md) really makes AI agents better: it runs the same test cases with and without the skill and scores them with assertions, pass@k and pass^k, a blind LLM judge, and cost and token use.

Operate it for me, step by step:

1. Connect. If you have the skill_bench_* tools, use them. If not, register the MCP server for yourself (Claude Code: \`claude mcp add skill-bench -- node "${root}/bench/mcp.mjs"\`, then reload) or, if you cannot, use the CLI: \`cd "${root}" && node bench/engine.mjs\`.
2. Ask me in one short message, then wait for my answers:
   - which skill to benchmark (call skill_bench_catalog and offer the skills it finds, or I give a path);
   - which agents and models to compare (offer the installed agents from the catalog; default: Claude Code with its default model);
   - the language for the report and the dashboard (English or Vietnamese);
   - trials per case (default ${trials}) and the spending cap per agent session (default $${budgetUsd});
   - whether you write the test cases or I give a suite file.
3. If you write the cases: read the skill's SKILL.md and the files it references. Write ${cases} realistic tasks a user would really ask, without naming the skill. Most should need the skill; add 1-2 control cases it should not change. Give each case checkable asserts (contains / regex / command, on the reply or on a file) and a rubric. Save them to ${root}/suites/<skill>.json. Show me the cases and the maximum cost (cases × trials × agents × 2 × cap, plus judging) and wait for my OK.
4. Start the run with skill_bench_start (lang = my language, open_dashboard = true) and tell me its id and any warnings. Check skill_bench_status every few minutes until it is done; the dashboard then opens on its own.
5. Report in my language: Δpass@1 with its 95% CI (if the CI includes 0, say plainly there is not enough evidence yet), the judge win rate, the cost and token difference, whether the skill was actually triggered, and the cases where the skill made things worse. End with 2-3 concrete ways to improve the skill and offer to rerun.
6. Housekeeping, when I ask: skill_bench_cleanup (dry_run first, tell me the size) removes temp workspaces; skill_bench_cancel stops a run; skill_bench_delete removes one run or every finished one. Tell me exactly what will be removed and wait for my OK before cancelling or deleting.

Never start a run before I confirm the cases and the cost: every run spends real API money.`,

  vi: (root) => `Bạn là trợ lý của tôi cho Skill Bench (${root}). Công cụ này đo xem một agent skill (thư mục có SKILL.md) có thật sự giúp AI agent làm tốt hơn không: chạy cùng một bộ case với và không có skill, rồi chấm bằng assertion, pass@k và pass^k, LLM judge mù, chi phí và token.

Hãy thao tác hộ tôi, từng bước:

1. Kết nối. Nếu bạn có các tool skill_bench_*, dùng chúng. Nếu chưa, tự đăng ký MCP server (Claude Code: \`claude mcp add skill-bench -- node "${root}/bench/mcp.mjs"\`, rồi tải lại) hoặc, nếu không được, dùng CLI: \`cd "${root}" && node bench/engine.mjs\`.
2. Hỏi tôi trong một tin nhắn ngắn rồi chờ tôi trả lời:
   - benchmark skill nào (gọi skill_bench_catalog và gợi ý các skill tìm thấy, hoặc tôi đưa đường dẫn);
   - so những agent và model nào (gợi ý các agent đã cài trong catalog; mặc định: Claude Code với model mặc định);
   - ngôn ngữ của báo cáo và dashboard (tiếng Việt hoặc tiếng Anh);
   - số trial mỗi case (mặc định ${trials}) và trần chi phí mỗi phiên agent (mặc định $${budgetUsd});
   - bạn tự viết case hay tôi đưa file suite.
3. Nếu bạn viết case: đọc SKILL.md của skill và các file nó tham chiếu. Viết ${cases} việc thực tế mà người dùng thật sẽ nhờ, không nhắc tên skill. Đa số case phải cần đến skill; thêm 1-2 case đối chứng mà skill không nên làm thay đổi kết quả. Mỗi case có assert kiểm tra được (contains / regex / command, trên câu trả lời hoặc trên file) và một rubric. Lưu vào ${root}/suites/<skill>.json. Cho tôi xem danh sách case và chi phí tối đa (case × trial × agent × 2 × trần, cộng phần judge) rồi chờ tôi đồng ý.
4. Chạy bằng skill_bench_start (lang = ngôn ngữ của tôi, open_dashboard = true), báo tôi id của run và các cảnh báo nếu có. Kiểm tra skill_bench_status vài phút một lần đến khi xong; dashboard sẽ tự mở.
5. Báo cáo bằng ngôn ngữ của tôi: Δpass@1 kèm khoảng tin cậy 95% (nếu khoảng này chứa 0, nói thẳng là chưa đủ bằng chứng), judge win rate, chênh lệch chi phí và token, skill có thật sự được kích hoạt không, và những case mà skill làm tệ hơn. Kết thúc bằng 2-3 cách cụ thể để cải thiện skill và đề nghị chạy lại.
6. Dọn dẹp, khi tôi yêu cầu: skill_bench_cleanup (chạy dry_run trước, báo tôi dung lượng) xóa workspace tạm; skill_bench_cancel dừng một run; skill_bench_delete xóa một run hoặc mọi run đã xong. Nói rõ cái gì sẽ bị xóa và chờ tôi đồng ý trước khi hủy hoặc xóa.

Không bao giờ bắt đầu run trước khi tôi xác nhận bộ case và chi phí: mỗi run đều tốn tiền API thật.`,
};

/** The agent prompt in `lang` (en or vi), with the template's absolute path filled in. */
export const agentPrompt = (lang, root) => (TEXT[lang] ?? TEXT.en)(root);
