# Skill Bench

Template đo xem một agent skill (thư mục có `SKILL.md`) có thật sự giúp AI agent làm tốt hơn không: cùng một bộ case
chạy với skill và không có skill, trên một hoặc nhiều agent (Claude Code, Codex, Gemini CLI, OpenCode, Cursor,
Copilot, Qwen Code hoặc lệnh bất kỳ), chấm theo các chuẩn đánh giá AI, xem trên dashboard đa ngôn ngữ (React +
shadcn/ui), và để AI agent tự vận hành qua MCP.

```
bench/engine.mjs        chạy A/B, chấm điểm, tổng hợp → runs/<id>/{run,status,results}.json; tự mở dashboard khi xong
bench/agents.mjs        adapter cho từng agent CLI (+ agents.test.mjs)
bench/mcp.mjs           MCP server: skill_bench_catalog/start/status/list/cancel/delete/cleanup + prompt "skill-bench-assistant"
bench/agent-prompt.mjs  prompt mẫu cho AI agent (en, vi), dùng chung cho dashboard và MCP
bench/api.mjs           plugin Vite: API runs/catalog/storage, hủy, xóa, dọn dẹp, tắt server
bench/stats.mjs         pass@k, pass^k, bootstrap CI (+ stats.test.mjs)
src/                    dashboard (Vite, React 19, Tailwind v4, shadcn/ui, Geist); chuỗi giao diện ở src/i18n.tsx
examples/               skill mẫu changelog-entry + suite của nó
```

## Bắt đầu

Cần Node 22+, Claude Code CLI (`claude`, dùng làm judge) và CLI của các agent muốn so, đã đăng nhập.

```bash
npm install
npm run dev        # http://localhost:5173
npm test
```

Có ba cách chạy:

1. **Nhờ AI agent (dễ nhất).** Trên dashboard, mở **Dùng với AI agent**, copy prompt (tiếng Anh hoặc tiếng Việt) và
   dán vào Claude Code, Codex, Gemini CLI, Cursor… Agent sẽ hỏi bạn muốn benchmark skill nào, so agent/model nào,
   ngôn ngữ báo cáo, số trial và ngân sách; tự đọc skill, viết bộ case, cho bạn xem chi phí tối đa, chạy sau khi bạn
   đồng ý, rồi báo cáo. Agent có MCP có thể dùng thẳng prompt `skill-bench-assistant` của server.
2. **Form trên dashboard:** nút **Chạy benchmark**.
3. **Terminal:**
   ```bash
   npm run bench -- --skill examples/skills/changelog-entry \
     --suite examples/suites/changelog-entry/suite.json --trials 3 \
     --target claude:claude-sonnet-5-5 --target codex --lang vi
   ```
   Tham số: `--target agent[:model]` (lặp lại để so), `--command` (agent `custom`), `--trials`, `--budget-usd`
   (trần mỗi phiên), `--parallel`, `--lang en|vi`, `--no-judge`, `--no-open`.

Khi run xong (từ agent hoặc terminal), engine tự mở dashboard ở trang kết quả, bằng ngôn ngữ của run; nếu dashboard
chưa chạy, engine tự khởi động nó (`SKILL_BENCH_PORT`, mặc định 5173). Run bắt đầu từ form thì không mở tab mới vì
trang đó đã tự cập nhật.

## Quản lý

- **Tắt dashboard:** nút nguồn ở header (hoặc `POST /api/shutdown`). Chỉ server dashboard dừng; benchmark đang chạy
  là process riêng nên vẫn tiếp tục và tự bật lại dashboard khi xong (trừ khi chạy với `--no-open`).
- **Hủy run:** nút **Hủy run** trên trang run đang chạy, dừng ngay mọi phiên agent của run; trial đã xong vẫn giữ.
- **Xóa run:** nút thùng rác ở từng dòng hoặc trên trang run (run đang chạy bị hủy trước).
- **Xóa lịch sử:** xóa mọi run đã xong; run đang chạy được giữ.
- **Dọn file tạm:** xóa workspace của agent trong `$TMPDIR/skill-bench` cho các run không còn chạy; kết quả,
  transcript và điểm số trong `runs/` vẫn giữ. Thanh "Lịch sử và dung lượng" cho biết dung lượng đang dùng.

Mọi thao tác xóa đều hỏi xác nhận và không hoàn tác được.

## MCP

Mở thư mục này bằng Claude Code: `.mcp.json` đã khai báo server `skill-bench`. Agent khác: trang **Dùng với AI agent**
có sẵn cấu hình cho Claude Code, Codex, Gemini CLI, Cursor và JSON chung; lệnh server là `node <thư mục>/bench/mcp.mjs`.

| Tool / prompt | Việc |
|---|---|
| `skill_bench_catalog` | agent (đã cài hay chưa), skill và suite tìm thấy, ngôn ngữ báo cáo |
| `skill_bench_start` | bắt đầu run: `skill`, `suite` hoặc `cases`, `targets`, `trials`, `budget_usd`, `lang`, `open_dashboard`… |
| `skill_bench_status` | tiến độ, chỉ số theo target, trial trượt, cảnh báo, link dashboard |
| `skill_bench_list` | mọi run |
| `skill_bench_cancel` | hủy run đang chạy (`run_id`) |
| `skill_bench_delete` | xóa một run (`run_id`) hoặc mọi run đã xong (`all_finished`) |
| `skill_bench_cleanup` | xóa workspace tạm; `dry_run` chỉ báo dung lượng |
| prompt `skill-bench-assistant` | prompt mẫu ở trên (`lang`) |

## Ngôn ngữ

Dashboard có tiếng Anh và tiếng Việt (nút EN/VI, nhớ lựa chọn; `?lang=vi` trên URL). Ngôn ngữ của run quyết định
ngôn ngữ nhận xét của judge và ngôn ngữ dashboard tự mở. Thêm ngôn ngữ: thêm mã vào `LANGS` ở `src/i18n.tsx` (dịch một
từ điển), `bench/engine.mjs` (tên ngôn ngữ cho judge) và `bench/agent-prompt.mjs` (bản dịch prompt).

## Agent

Điều kiện "có skill" chép skill vào thư mục mà agent đó tự tìm skill; agent chưa xác nhận hỗ trợ skill thì nhận thêm
một chỉ mục skill (tên, mô tả, đường dẫn SKILL.md) trong `AGENTS.md`. Judge luôn là Claude Code để mọi agent được chấm
bằng cùng một thước đo.

| id | Chạy | Skill | Đọc được |
|---|---|---|---|
| `claude` | `claude -p --output-format stream-json --permission-mode acceptEdits --allowedTools …` | `.claude/skills` | reply, tool call, token, chi phí, lượt |
| `codex` | `codex exec --json --sandbox workspace-write --ignore-user-config` | `.agents/skills` | reply, tool call, token |
| `gemini` | `gemini -p --approval-mode=yolo --skip-trust -o stream-json` (`GEMINI_SANDBOX=false`) | `.agents/skills` | reply, tool call, token |
| `opencode` | `opencode run --standalone --auto --format json` | `.agents/skills` | reply, tool call, token, chi phí, lượt |
| `cursor` | `cursor-agent -p --force --trust --output-format stream-json` | `.agents/skills` + `AGENTS.md` | reply, tool call |
| `copilot` | `copilot -p --allow-all --no-ask-user -s` | `.agents/skills` | reply |
| `qwen` | `qwen -p --yolo -o stream-json` | `.agents/skills` | như Claude Code |
| `custom` | lệnh bất kỳ; prompt ở `$BENCH_PROMPT`, model ở `$BENCH_MODEL`, stdout là reply | `.agents/skills` + `AGENTS.md` | reply |

Cờ theo tài liệu chính thức tháng 12/2026; trên máy này mới chạy thật `claude` và `custom`. Chưa xác nhận: Cursor CLI
có tự nạp skill không (tài liệu đã chuyển sang Grok Build), schema JSON của Copilot, tên trường token của Qwen,
và Gemini/Copilot có nạp skill dự án khi chạy headless không. Chạy thử 1 trial với mỗi agent mới trước khi tin số liệu.

Thêm agent: thêm một mục vào `AGENTS` trong `bench/agents.mjs` (`command`, `skillDir` hoặc `instructionFile`,
`globalSkillDirs`, `parse`) và một test parse trong `agents.test.mjs`.

**Baseline sạch:** nhiều agent còn nạp skill toàn cục (`~/.agents/skills`, `~/.gemini/skills`…). Nếu skill đang
benchmark nằm sẵn ở đó, bên "không skill" cũng có skill; engine cảnh báo khi phát hiện, hãy tạm chuyển nó đi.

## Viết suite

```json
{
  "name": "my-skill",
  "tools": ["Read", "Write", "Edit", "Skill", "Bash(npm:*)"],
  "cases": [
    {
      "id": "case-1",
      "prompt": "Việc giao cho agent, viết như người dùng thật sẽ viết",
      "files": "fixtures/case-1",
      "assert": [
        { "type": "regex", "file": "out.md", "value": "^# Title", "flags": "m" },
        { "type": "contains", "value": "TODO", "not": true },
        { "type": "command", "value": "npm test" }
      ],
      "rubric": "Tiêu chí đạt riêng của case, cho LLM judge"
    }
  ]
}
```

- `assert`: `contains` / `regex` trên câu trả lời cuối hoặc `file`; `command` chạy lệnh shell trong workspace, đạt
  khi exit 0. `not` đảo kết quả. Mỗi case cần ít nhất một assert hoặc một rubric.
- `files`: thư mục fixture chép vào workspace (tương đối với file suite). Suite tự viết đặt trong `suites/`.
- `tools`: `--allowedTools` của Claude Code; agent khác dùng chế độ tự duyệt của chính nó trong workspace tạm.
- Nên có case đối chứng mà skill *không* nên làm thay đổi kết quả.

Trial **đạt** khi không lỗi, mọi assert đạt và (nếu có rubric và judge) judge xác nhận đạt rubric.

## Chuẩn đánh giá

| Nhóm | Chỉ số | Nguồn |
|---|---|---|
| Thành công | pass@1, pass@k | Chen et al. 2021 (HumanEval) |
| Độ ổn định | pass^k: cả k lần đều đạt | Yao et al. 2024 (τ-bench) |
| Chất lượng | LLM judge 1–10: đúng đắn, đầy đủ, tuân thủ yêu cầu, chất lượng, an toàn; đạt rubric | HELM (đa tiêu chí), G-Eval |
| So sánh cặp | win rate, judge mù, đổi vị trí A/B ngẫu nhiên | Zheng et al. 2023 (MT-Bench, Chatbot Arena) |
| Ý nghĩa thống kê | Δ pass@1 ghép cặp theo case, 95% CI bootstrap | thực hành chuẩn của eval |
| Hiệu năng agent | chi phí, token vào/ra, lượt, thời gian, tool calls, lỗi | SWE-bench, τ-bench |
| Riêng cho skill | tỉ lệ skill được kích hoạt | Anthropic skill-creator evals |

Kiểm soát: cùng prompt, agent, model và ngân sách; mỗi trial là một phiên mới trong thư mục tạm riêng
(`$TMPDIR/skill-bench`), nên không lẫn `CLAUDE.md`/`AGENTS.md` của repo. Bản chụp skill lưu trong `runs/<id>/skill`.

## Lưu ý

- Mỗi run tốn tiền API thật: tối đa `case × trial × target × 2 × budget` cộng phần judge. Chỉ Claude Code và
  OpenCode có trần chi phí theo phiên; agent khác dừng theo timeout (20 phút).
- Agent chạy ở chế độ tự duyệt trong thư mục tạm, và `command` assert chạy lệnh shell: chỉ dùng suite bạn tin.
- CI rộng hoặc chứa 0 thì chưa kết luận được: tăng số case trước, rồi tới số trial.
- So *giữa* các agent không công bằng tuyệt đối (quyền công cụ khác nhau); so có/không skill *trên cùng agent* mới
  là phép đo chính.
- `POST /api/runs` chỉ nhận request cùng origin; đừng mở dashboard ra mạng ngoài (`--host`).
