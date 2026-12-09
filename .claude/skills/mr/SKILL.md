---
name: mr
description: Commit các thay đổi đang làm với mô tả ngắn gọn, push branch lên origin, rồi mở Pull Request (merge request) vào main. Dùng khi người dùng gõ /mr hoặc nói "mr đi", "merge và push lên", "tạo PR". Không bao giờ merge thẳng vào main.
---

# /mr — commit, push, mở Pull Request

Quy tắc của repo này: **mọi thay đổi vào `main` phải đi qua Pull Request**,
@TheBlueStars là người review/merge. Skill này KHÔNG chạy `git merge` vào
`main` và KHÔNG tự merge PR — nó chỉ đưa việc đã làm lên thành một PR
sẵn sàng để review.

## Các bước

### 1. Kiểm tra branch

```bash
git branch --show-current
```

- Nếu đang ở `main`: **dừng lại**. Báo người dùng là không được commit trực
  tiếp lên main, và đề nghị tạo branch mới (`git switch -c feat/g13-xxx-<slug>`)
  — hỏi tên branch/mã task nếu không suy ra được từ nội dung thay đổi.
- Nếu đang ở branch khác: tiếp tục.

### 2. Xem đã làm những gì

Chạy song song:

```bash
git status --short
git diff --stat HEAD
git log origin/main..HEAD --oneline
```

Nếu `git status` trống và `git log origin/main..HEAD` cũng trống → không có gì
để làm, báo người dùng rồi dừng.

Đọc diff thật (`git diff HEAD`, `git diff --cached`) đủ để viết mô tả **chính
xác**. Không đoán nội dung thay đổi từ tên file.

### 3. Soát file trước khi stage

Trước khi `git add`, nhìn qua `git status --short` và cảnh báo người dùng nếu
thấy file không nên commit:

- secrets / `.env*`
- output build (`dist/`, `build/`, `coverage/`)
- tài liệu góp ý/thiết kế nháp (`docs/GOP_Y_*`, `docs/THIET_KE_CSDL.md` —
  những file này đã nằm trong `.git/info/exclude`, nếu chúng xuất hiện lại thì
  là dấu hiệu có gì sai)

Nếu có file đáng ngờ, hỏi trước. Nếu sạch:

```bash
git add -A
```

### 4. Commit với mô tả ngắn gọn

Quy ước commit message của repo: lấy mã task từ tên branch
(`feat/g13-060-create-case` → `G13-060`).

```
G13-060: <một dòng ngắn, tiếng Việt, mô tả việc đã làm>

- <gạch đầu dòng cho từng thay đổi đáng kể>
- <...>

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
```

Dòng đầu ngắn (≤ 72 ký tự), ở dạng việc đã làm ("đổi tên type sang tiếng Anh"),
không phải tên file. Phần body chỉ liệt kê những thay đổi thực sự có trong
diff. Nếu branch không có mã task thì bỏ prefix.

Commit bằng heredoc để giữ nguyên dòng:

```bash
git commit -F - <<'MSG'
G13-060: ...
MSG
```

Nếu đã có commit sẵn trên branch và working tree sạch → bỏ qua bước này,
đi thẳng tới push.

### 5. Push

```bash
git push -u origin HEAD
```

Nếu push bị từ chối vì remote đã đi trước (`non-fast-forward`): **tuyệt đối
không ghi đè lịch sử nhánh trên remote**. Báo người dùng và đề nghị
`git pull --rebase origin <branch>` trước rồi push lại.

### 6. Mở Pull Request

Thử `gh` trước:

```bash
gh pr create --base main --head "$(git branch --show-current)" \
  --title "<cùng dòng đầu của commit>" --body-file - <<'BODY'
## Đã làm
- <gạch đầu dòng>

## Kiểm chứng
- <lệnh test/typecheck đã chạy và kết quả thật, ví dụ: `npx tsc --noEmit` pass cả frontend và backend>

🤖 Generated with [Claude Code](https://claude.com/claude-code)
BODY
```

**`gh` hiện chưa được cài trên máy này.** Nếu `gh` không có (hoặc chưa
`gh auth login`), đừng cố cài — thay vào đó in ra link tạo PR cho người dùng
bấm:

```
https://github.com/tai53/hkdn-g13-quanly-hoso/compare/main...<branch>?expand=1
```

rồi in sẵn phần tiêu đề + body ở trên để người dùng copy vào form PR.

Phần "Kiểm chứng" chỉ ghi những lệnh **đã chạy thật** và kết quả thật. Nếu
chưa chạy test/typecheck thì ghi rõ là chưa chạy, không bịa.

### 7. Báo lại

Một đoạn ngắn: branch nào, commit gì, đã push chưa, link PR (hoặc link tạo PR).
Nói rõ là PR đang chờ @TheBlueStars review — chưa merge.

## Tham số

- `/mr` — chạy đủ luồng trên.
- `/mr <mô tả>` — dùng `<mô tả>` làm dòng đầu của commit/PR thay vì tự sinh,
  nhưng vẫn phải đọc diff để viết phần body cho đúng.
