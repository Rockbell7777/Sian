# 시안 · Sian

**[한국어](#한국어) · [English](#english)** &nbsp; | &nbsp; **[Windows x64 다운로드 · Download](https://github.com/Rockbell7777/Sian/releases/download/v1.4.2/Sian-1.4.2-win-x64.zip)** · [릴리스 · Releases](https://github.com/Rockbell7777/Sian/releases/latest)

**“이 버튼을 여기로 옮기면 어떨까?”** 내 웹 화면의 사본에서 직접 옮겨 보고, 배치를 비교한 뒤 메모와 함께 AI에 보여 주세요. 원본 코드는 그대로 유지됩니다.

**“What if this button went here?”** Drag it into place on a copy of your web page, compare layouts and share your notes with an AI assistant. Sian leaves your project files untouched.

**[Source Available](LICENSE)** · 개인·업무용 무료입니다. 별도 배포와 판매에는 사전 허락이 필요합니다.

Free for personal and business use. Separate redistribution or sale requires prior permission.

![여행 노트에서 일정 추가 버튼을 옮기고 메모를 남긴 모습 / Moving the Add a stop button and leaving a note in the travel journal](docs/layout.png)

## 한국어

버튼 세 개를 옮기려다 캡처 위에 화살표 세 개를 그려 보셨나요? 화살표를 다 그리고도 결과는 상상해야 했습니다. [시안을 만든 이야기](docs/INTRO.ko.md)

### 바로 써 보기

1. [Windows x64용 ZIP](https://github.com/Rockbell7777/Sian/releases/download/v1.4.2/Sian-1.4.2-win-x64.zip)을 풀고 **Sian.exe**를 두 번 클릭합니다. [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/), Microsoft Edge와 .NET Framework 4.8이 필요합니다. AI 계정이나 Node.js 설치 없이 사용할 수 있습니다.
2. **여행 노트로 연습하기**를 선택하거나 내 PC의 HTML 파일 하나를 첫 화면에 끌어다 놓습니다. 실행 중인 앱은 `http://localhost:5173` 같은 로컬 주소로 여세요.
3. 버튼을 드래그하고 두 번 클릭해 이유를 적습니다. **Space**를 누르고 있으면 원래 위치를 볼 수 있습니다.
4. **토론 준비**로 v1을 남깁니다. 배치를 바꾼 뒤 한 번 더 누르면 v2가 됩니다. **보관함**에서 두 버전을 나란히 살펴보세요.
5. 자주 다시 볼 버전은 **계속 보관**으로 표시하세요. 보관을 해제할 때까지 해당 버전이 포함된 기록 삭제를 막습니다. 보관함 하단에 이 세션의 장면과 이미지 용량이 표시됩니다.

홈 아래의 언어 선택 메뉴에서 한국어와 영어를 전환할 수 있습니다. 저장된 장면과 메모는 작성한 언어를 유지합니다.

![보관함에서 처음 배치와 두 번째 배치를 비교하는 모습](docs/versions.png)

### 개발하던 AI 대화에서 바로 열기

> **나** — 카드 한도를 초과했는데 ‘다시 결제하기’만 눈에 띄네. 결제 수단 변경 버튼이 어디 있지?
>
> **AI** — 지금은 카드 번호 옆에 있어요. 한도 초과 안내 옆으로 옮겨 볼까요?
>
> **나** — 응, 일단 지금 결제 실패 화면을 시안으로 띄워 줘. 코드는 그대로 둬.

처음이라면 시안 홈에서 **AI와 시작하기 → Codex · Work · CLI**를 누르고 `카드 한도 초과 안내가 뜬 결제 화면`을 입력하세요. **시작 문구 복사**를 눌러 실행 경로가 담긴 요청을 개발하던 대화에 붙여 넣습니다. Codex 앱, Codex CLI, CodePet 등에서 이 PC의 명령을 실행할 수 있는 대화에 사용하세요.

GitHub에서 예시를 복사한다면 첫 줄의 경로를 실제 위치로 바꾸세요.

```text
PowerShell에서 & 'C:\앱\Sian.exe' --guide 를 먼저 읽어 줘.
지금 개발 중인 앱에서 결제 실패 안내가 열린 화면을 시안으로 띄워 줘.
로컬 주소나 별도 임시 HTML로 그 상태를 준비하고 --screen "결제 실패" --session shop --json 으로 열어 줘.
원본 코드는 그대로 둬. 실행 권한이 없으면 내가 열 주소나 파일을 알려 줘.
```

AI가 해당 상태를 준비하면 시안이 그 화면을 엽니다. 화면 이름만으로 로그인이나 클릭 순서가 재생되지는 않습니다. 일반 ChatGPT 대화에서는 직접 HTML이나 로컬 주소를 열고 아래 1단계부터 따라 하세요.

1. **직접 옮겨 보기** ‘결제 수단 변경’을 한도 초과 안내 옆으로 끌어 놓고 “안내 옆에서 바로 카드를 바꿀 수 있게 해 주세요”라고 메모합니다. **Space**를 눌러 원래 위치와 비교하세요.
2. **대화로 돌아가기** **토론 준비**를 누릅니다. ChatGPT에는 **Chat → 한 장으로 복사**로 만든 이미지를, 로컬 명령을 실행할 수 있는 코딩 도구에는 **CLI → 명령문 복사**로 만든 요청을 붙여 넣습니다. 둘 중 하나만 보내면 됩니다.
3. **의도가 전달됐는지 확인하기** “무엇이 바뀌었어? 모바일에서는 어떻게 배치할까?”라고 물어보세요.

> **답변 예시** — ‘결제 수단 변경’을 왼쪽 20px, 위로 117px 옮겨 한도 초과 안내 옆에 두셨네요. 좁은 화면에서는 안내 바로 아래에 버튼을 두면 문구가 덜 잘리겠어요.

**다시 열 때** 세션마다 보관함이 따로 있습니다. 위 예시를 썼다면 시안 폴더의 PowerShell에서 `.\Sian.exe open --session shop`으로 이어서 보세요. 실행 파일을 두 번 클릭하면 기본 세션인 `web`이 열립니다.

### 내 화면으로 시작하기

- **개발 서버**를 쓰면 명령 창을 켜 둔 채 브라우저의 로컬 주소를 시안 홈에 붙여 넣으세요. HTML 파일을 찾을 필요가 없습니다. 왼쪽 위 로고를 누르면 홈으로 돌아갑니다.
- **실행 → 장면 저장**을 누르면 잠깐 뜬 안내나 펼쳐 놓은 메뉴도 나중에 다시 편집할 수 있습니다. 이미 다른 브라우저 탭에 떠 있다면 [로컬 장면 복사 확장 사용법](START.ko.md)을 참고하세요.
- **편집**에서는 화면 사본만 바뀝니다. 내부 목록도 휠로 내릴 수 있습니다. 편집 화면을 열면 변경 전에도 이 PC에 초안으로 저장합니다. 메모와 배치를 바꿀 때도 자동 저장됩니다.
- **내 프로젝트**에서 한 화면의 **이어서 편집**을 누르면 저장한 초안으로, **원본 실행**을 누르면 현재 파일이나 서버로 돌아갑니다. **＋ 화면 추가**로 다른 폴더의 화면도 한데 모으세요.
- 선택한 요소 이름을 누르면 **최상위**부터 현재 위치까지 펼쳐집니다. **Ctrl+D**로 같은 화면에 사본을 만들고 직접 옮겨 보세요. **Ctrl+C → Ctrl+V**도 지원합니다.
- **그리기**에서 화살표, 직선, 곡선, 자유선, 사각형과 타원을 그려 표시하세요. 그림과 복제본에 각각 메모를 달거나 삭제할 수 있습니다.
- **단축키와 조작법**은 홈 하단이나 편집기 아래의 키보드 버튼, `Ctrl+/` 키로 열 수 있습니다. 버튼 속 아이콘을 Ctrl+클릭으로 집으려면 **안쪽 요소 선택 → Ctrl → 저장**을 누르세요.
- **보관함**은 프로젝트마다 로비 v1, 게임 v2처럼 화면을 넘나들며 기록합니다. 화면별로 좁혀 보거나, **반영본 불러오기**로 제안과 수정된 실제 화면을 비교하세요. 예전 안에서 **여기서 편집**을 선택하면 변경 중이던 초안도 복원용으로 보관됩니다.
- **자동 정리**는 기본으로 꺼져 있습니다. 보관함에서 기간과 용량을 지정한 뒤 삭제 후보를 확인하세요. [보호되는 기록과 적용 시점](START.ko.md)
- 홈의 **연결 해제**는 바로가기를 정리합니다. 보관함의 **⋯**에서 시안이나 프로젝트 기록을 삭제할 수 있고, 버전은 하나씩 삭제할 수 있습니다.

### 함께 보기

| 사용 환경 | 전달 방법 |
|---|---|
| 웹·앱 채팅창 | **토론 준비 → Chat → 한 장으로 복사**를 누르고 [화면과 메모](docs/share.png)를 붙여 넣습니다. |
| 내 PC에서 명령을 실행하는 코딩 도구 | **CLI → 명령문 복사**를 눌러 읽기 요청을 붙여 넣습니다. 실행 경로와 정확한 버전이 포함됩니다. |
| 로컬 MCP를 지원하는 데스크톱 앱 | **AI 연결**에서 설정합니다. **MCP** 탭의 요청으로 해당 세션의 토론 대상 한 버전을 조회합니다. |

시안은 대화방을 감시하거나 메시지를 보내지 않습니다. 먼저 혼자 배치를 실험해도 됩니다. [데스크톱, CLI, MCP 설정](docs/CONNECT.ko.md)

### 지원 범위

- 로컬 HTML과 같은 폴더 아래의 스타일, 스크립트, 이미지 및 글꼴을 지원합니다. 로컬 개발 서버는 입력한 주소의 출처로 보내는 GET 요청만 허용합니다.
- 기존 브라우저의 로그인 상태, 다른 서버에서 불러오는 리소스, 실시간 통신에 의존하는 화면은 달라질 수 있습니다. 캔버스 안의 그림, 동영상, 별도 프레임, 가상 목록은 개별 HTML 요소처럼 다룰 수 없습니다.
- 신뢰하는 테스트 화면만 여세요. 미리보기에서는 페이지의 스크립트가 실행됩니다. 장면과 메모는 PC에 암호화 없이 저장됩니다. 공유 전 개인정보가 보이는지 확인하세요. AI가 읽은 뒤에는 해당 서비스의 데이터 처리 정책이 적용됩니다.

### 소스에서 실행하기

Windows x64, Node.js 24, Edge, WebView2 Runtime, .NET Framework 4.8 환경에서 소스 폴더를 열고 실행합니다. 소스에서 전용 창을 처음 띄울 때 WebView2 SDK를 가져옵니다. [오프라인 준비와 브라우저 모드](docs/BUILD.ko.md)

```powershell
npm.cmd ci
npm.cmd start
```

### 이용과 기여

개인과 조직 모두 업무에 무료로 쓸 수 있습니다. 직접 빌드·수정하거나 GitHub에서 포크하고 PR을 보낼 수 있습니다. 원본과 수정본의 별도 배포·판매에는 사전 허락이 필요합니다. [이용 및 기여 조건](LICENSE)

[처음 사용하기](START.ko.md) · [AI 연결](docs/CONNECT.ko.md) · [빌드와 검사](docs/BUILD.ko.md) · [변경 내역](CHANGELOG.md)

---

## English

Should **Add a stop** sit beside the day selector or at the top of the page? Try both in the travel journal, compare them side by side and send the version you prefer with a note explaining why.

### Get started on Windows

1. [Download the Windows x64 ZIP](https://github.com/Rockbell7777/Sian/releases/download/v1.4.2/Sian-1.4.2-win-x64.zip), extract it and open **Sian.exe**. Sian uses the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/), Microsoft Edge and .NET Framework 4.8. You can try it without an AI account or a separate Node.js installation.
2. Choose **English** at the bottom of the home screen, then select **Try the travel journal**. Switching languages leaves your saved scenes and notes in their original language.
3. Drag **Add a stop** next to the day selector. Double-click it to leave a note. Hold **Space** to see the original layout.
4. Click **Prepare review** to save v1. Move the button again and prepare a second review. Open **Library** and select the project's version count to [compare the two layouts](docs/versions.png).
5. Choose **Keep** to protect a version from deletion. The bottom of the library shows how much space the current session's scenes and images use.

### Open a screen from your coding assistant

> **You** — The card is over its limit, but “Try again” is the first thing I see. Where do I switch cards?
>
> **Assistant** — The button is next to the card number. Should we move it next to the error message?
>
> **You** — Open the current checkout screen in Sian with the error showing. Leave the code alone for now.

For your first request, choose **Start with AI → Codex · Work · CLI** on the Sian home screen. Enter `Checkout with the card limit error visible`, select **Copy prompt**, and paste it into your existing development conversation. The prompt includes the path to Sian on your PC. This works with the Codex app, Codex CLI or a tool such as CodePet when the session can run local commands.

If your assistant can run local commands, you can also copy this example. Replace the path on the first line with the location of your executable.

```text
In PowerShell, run & 'C:\Apps\Sian.exe' --guide and read the output.
Open this project's checkout screen in Sian with the payment error visible.
Prepare that state at a local URL or in a temporary HTML file, then open it
with --screen "Payment error" --session shop --json.
Leave my project files untouched. If you can't run local commands,
tell me which URL or file to open.
```

Your assistant prepares the page and Sian opens it. The screen name labels the scene. It does not replay sign-ins or clicks. If you're using a regular ChatGPT conversation, open the HTML file or local URL yourself and start here.

1. **Try the change.** Drag “Change payment method” next to the error. Add a note asking to let people switch cards right there. Hold **Space** to compare the original position.
2. **Return to the conversation.** Choose **Prepare review**. For ChatGPT, select **Chat → Copy as one image** and paste the image. For a coding assistant that can run local commands, select **CLI → Copy command** and paste the request. You only need one of the two.
3. **Check what came through.** Ask, “What changed? How would you lay this out on a phone?”

> **Example reply** — You moved “Change payment method” 20 px left and 117 px up, next to the error message. On a narrow screen I'd put the button just below the message so the text has room to wrap.

**To pick up where you left off**, open the same session. Each session has its own library. For the example above, run `.\Sian.exe open --session shop` in PowerShell from the Sian folder. Double-clicking the executable opens the default `web` session.

### Review your own app

- **Open a page.** Drop an HTML file onto the home screen, or leave your development server running and paste its local URL, such as `http://localhost:5173`. Click the Sian logo to return home.
- **Capture a moment.** In **Run**, open a menu or trigger a message, then click **Save scene**. For a page already open in Edge, see [how to copy a local tab](START.en.md#review-your-own-app).
- **Resume a draft.** **Edit** saves a copy on your PC as soon as the screen opens. Layout changes and notes save automatically. In **My projects**, choose **Continue** for the draft or **Run source** for the current file or server. Use **＋ Add screen** to group pages from different folders.
- **Select and duplicate.** Click the selected element's name to see its place in the hierarchy. Press **Ctrl+D** to duplicate it, or use **Ctrl+C** and **Ctrl+V** within the same scene. To select an icon inside a button, use **Alt+Click**. To change that shortcut, press **Ctrl+/** and choose **Select inner element → Ctrl → Save**.
- **Mark up the layout.** Use **Draw** for arrows, lines, curves, freehand strokes, rectangles and ellipses. Each drawing and duplicate can have its own note.
- **Compare changes.** Versions are numbered across all screens in a project. Filter by screen in **Library** or choose **Load result** to compare a proposal with the updated app. **Edit from here** keeps a backup of the draft you were working on.
- **Manage storage.** **Unlink** removes a shortcut and keeps the history. Use **⋯** in **Library** to delete records. **Auto cleanup** is off by default. You can set an age or size limit and review the proposed deletions before confirming. [See which versions stay protected](START.en.md#keep-versions).

### Share a review

Choose **Prepare review**, then pick the option that matches your assistant.

| Where you work | What to do |
|---|---|
| **Chat** in a browser or app | Select **Copy as one image** and paste the [numbered layout and notes](docs/share.png) into your chat. |
| **CLI** with access to your PC | Select **Copy command** and paste the request into your coding session. It includes the executable path and the exact version to read. |
| **MCP** in a compatible desktop app | Set up the client under **Connect AI**. Use the request in the **MCP** tab to read the selected review in that session. **Revoke access** stops future reads. |

Sian does not monitor conversations or send messages. Check images and notes for private details before sharing. [More about sharing](START.en.md#ask-for-feedback)

### Supported pages and limitations

- Open trusted pages only. Their scripts run in the preview. Keep local styles, scripts, images and fonts in the HTML file's folder or its subfolders. For local servers, the preview allows same-origin GET requests.
- Pages that rely on an existing browser login, external services or real-time connections may look different. Content inside canvases, videos, embedded frames and virtualized lists may be unavailable for individual selection.
- Scenes and notes are stored locally without encryption. Once you share a review, the receiving service's data policies apply.

### Run from source

On Windows x64, install Node.js 24 in addition to the desktop requirements above. Open PowerShell in the repository root and run these commands. The first launch of the desktop window downloads the WebView2 SDK.

```powershell
npm.cmd ci
npm.cmd start
```

### License and contributions

Sian is free for personal and business use. You can build and modify it locally, fork it on GitHub and submit pull requests. Separate redistribution or sale of original or modified copies requires prior permission. [License and contribution terms](LICENSE)

[English guide](START.en.md) · [Releases and checksums](https://github.com/Rockbell7777/Sian/releases/latest) · [Build and test instructions in Korean](docs/BUILD.ko.md) · [한국어](#한국어)
