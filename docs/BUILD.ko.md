# 소스에서 시안 실행하기

Windows x64, .NET Framework 4.8, [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/), Microsoft Edge와 Node.js 24 환경을 사용합니다. Windows 실행판의 빌드와 검증에 사용한 Node.js 버전은 24.22.1입니다. 저장소 루트에서 PowerShell을 여세요.

```powershell
npm.cmd ci
npm.cmd test
npm.cmd start
```

`시안 열기.cmd`도 같은 소스 실행 경로입니다. 별도 PATH 등록은 필요 없습니다. `node review.mjs --help`에서 사용할 수 있는 명령을 확인하세요.

소스에서 전용 창을 처음 실행하거나 배포물을 빌드할 때 [WebView2 SDK 1.0.4370.26](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.4370.26)을 NuGet에서 가져옵니다. 오프라인 빌드에서는 `SIAN_WEBVIEW2_SDK`를 해당 버전의 `.nupkg` 파일로 지정하세요. `tools/webview.mjs`가 SHA-256을 대조한 뒤 필요한 파일만 추출합니다. 앱 사용자는 SDK를 따로 받을 필요가 없습니다.

## 화면 열기

```powershell
node review.mjs --guide
node review.mjs --capabilities
node review.mjs open demo
node review.mjs compare --original current.html A.html B.html C.html --name '장바구니' --json
node review.mjs open demo --edge --session fallback
node review.mjs open http://localhost:5173/orders --screen "주문" --new-project "스토어" --session shop --json
node review.mjs open "C:\work\sample\index.html"
node review.mjs open http://localhost:5173 --session design
node review.mjs open "C:\work\sample\moment.sian"
```

`open --json`은 해당 세션에서 편집기를 준비한 뒤 응답합니다. `--screen`은 준비한 화면의 이름입니다. 다른 주소나 파일도 `--project`와 `list --json`의 `projectKey`로 묶을 수 있습니다. [코딩 도구로 먼저 열기](CONNECT.ko.md)

HTML을 열면 해당 폴더와 하위 폴더의 필요한 정적 리소스만 읽습니다. 로컬 URL을 열면 지정한 출처에 필요한 GET 요청만 보냅니다. 두 경우 모두 사용자가 먼저 선택한 원본만 엽니다. 화면 사본은 고정된 크기로 렌더링하며 드래그 값은 이 크기를 기준으로 한 CSS 픽셀입니다. 최종 반응형 레이아웃을 구현할 때 이 값을 절대 좌표로 그대로 옮기지 마세요.

`.sian`은 시안의 선택형 브라우저 확장에서 내보낸 로컬 장면입니다. 기존 창에서도 가져오기 전에 확인하며 원본 앱을 실행하지 않습니다. Edge에서 `web/tab` 폴더를 압축 해제된 확장으로 로드할 수 있습니다. 언어별 파일이 있는 `_locales` 폴더도 함께 유지하세요. 확장 설치 없이도 서버 주소와 HTML 파일을 열 수 있습니다.

소스 환경에서 신뢰하는 Vite 프로젝트를 매번 선택하고 싶다면 소스 폴더에 아래 형식의 `projects.local.json`을 직접 만듭니다. 없어도 됩니다.

```json
[
  {"key":"schedule","title":"일정표","root":"../schedule"}
]
```

- `root`는 시안 소스 폴더 기준으로 해석합니다. 해당 프로젝트의 `index.html`과 설치된 Vite가 필요합니다.
- 이 옵션은 해당 프로젝트에 설치된 빌드 도구를 실행합니다. 설정 파일을 사용하지 않고 메모리에 빌드합니다. 복잡한 플러그인이나 별도 설정이 필요한 앱은 자체 개발 서버를 켜고 주소로 여세요.
- 빌드가 실패하면 기존 `dist`의 정적 결과가 있을 때만 해당 화면을 사용하고 표시합니다.
- 독립 실행판은 이 목록을 자동으로 읽지 않습니다. 소스 폴더 옆의 EXE는 해당 폴더의 설정 파일과 보관함을 사용합니다. 홈의 등록과 연결 해제는 세션별로 기억하며 설정 파일 자체를 바꾸지 않습니다. 개인 프로젝트와 테스트 데이터는 배포 목록에 포함되지 않습니다.

## 검증

| 명령 | 검사 범위 |
|---|---|
| `npm.cmd test` | 좌표, 저장·복원, 구버전 백업·이관과 실패 처리, 입력 범위, CLI와 실제 MCP 클라이언트의 stdio 요청 |
| `npm.cmd run verify` | 전용 Edge에서 무편집 초안 복원, 프로젝트 통합 목록과 동명 프로젝트 구분, 다른 세션의 화면 열기와 검색, 동일 화면 중복 방지, 저장 실패와 재시도, 처음 열기, 파일과 로컬 서버, 연결 실패 복구, 경로 검색, 스크롤바, 중첩된 요소와 내보내기 좌표, 터치 에뮬레이션, 프로젝트별 비교·삭제, 계속 보관, 반영 결과, 뒤로 가기, 구버전 장면 호환, 단축키 검색·변경·복원, 한국어·영어 전환, 전달 UI, 계층 메뉴, 사본 편집, 그리기, 첫 사용, 화면 필터와 자동 정리 |
| `npm.cmd run test:view` | 테스트 전용 WebView2 호스트에서 다른 세션의 초안 열기와 같은 창에서 저장, 창 아이콘 대조, 포인터·키 입력 합성, Alt+좌우, 복제, 토론 이미지, 장면 가져오기 취소, 닫는 중 메모 저장과 PNG 캡처 |
| `npm.cmd run test:tabs` | 빈 Edge 프로필의 실제 확장과 로컬 모의 페이지로 입력값 제외, 붙여넣기, 파일 가져오기, 반영본 비교 검사 |
| `npm.cmd run verify:design` | 여러 후보와 반영본 등록, 터치·키보드 비교, 독립 편집·버전 복원, 문구와 스타일, 주변 밀기, 선택한 화면 전달 및 재실행. `verify`에도 포함됩니다. |
| `npm.cmd run fidelity` | 격리된 테스트 화면의 애니메이션을 같은 시점에 멈춘 뒤 원본과 고정본의 위치와 픽셀을 대조합니다. 위치 오차 1px 이내, 픽셀 차이 1% 미만을 확인합니다. |
| `npm.cmd run story` | 예제의 두 요소를 옮긴 뒤 기록과 소개용 PNG 생성 |

검증 데이터와 이미지는 `.temp`에 남습니다. 사용자가 열어 둔 브라우저와 보관함을 쓰지 않습니다. 클립보드 검사는 테스트 페이지에서만 대체 구현을 사용합니다.

## Windows 배포물 만들기

소스 실행 창과 배포판의 창, 실행 파일이 모두 `web/logo.ico`를 사용합니다. `web/logo.svg`를 변경한 경우 `npm.cmd run build:icon`으로 Windows 아이콘을 다시 만든 뒤 빌드하세요.

Windows x64의 .NET Framework C# 컴파일러와 Edge가 필요합니다. 빌드에 쓰는 Node 실행 파일과 런타임 의존성이 포함됩니다. 첫 빌드는 사용 중인 버전의 [Node.js 라이선스 원문](https://github.com/nodejs/node/blob/v24.22.1/LICENSE)을 가져옵니다. 오프라인 빌드에서는 같은 버전의 원문 파일을 환경 변수 `SIAN_NODE_LICENSE`로 지정하세요.

```powershell
npm.cmd run build:win
npm.cmd run test:win -- --window
npm.cmd run package:win
npm.cmd run test:package
```

1. `build:win`은 명시한 실행 파일과 의존성 목록으로 EXE를 빌드합니다. 소스 폴더에는 최신 `Sian.exe`를 두고 버전별 사본은 `versions/Sian-1.5.0.exe`처럼 보관합니다. 기존 `Sian.exe`는 직전 빌드와 일치할 때만 갱신합니다. 평소에는 소스 폴더의 `Sian.exe`를 사용하세요. 하위 폴더의 보관본은 다른 데이터 폴더를 사용할 수 있습니다.
2. `test:win`은 경로에 한글과 공백이 있는 격리 폴더에서 실행합니다. `--window`는 실제 테스트용 창을 띄워 같은 세션은 숨기거나 최소화한 기존 창을 복원하고 다른 세션은 별도 창을 여는지 확인합니다. 테스트용 WebView2에 `--no-sandbox`나 원격 디버깅 포트 옵션이 없는지 확인하고 네이티브 창 제목과 두 크기의 아이콘을 검사합니다. HTML과 `.sian` 파일을 기존 창으로 전달한 뒤 닫습니다. 로컬 코딩 도구가 `open --json`으로 이름을 붙인 두 화면을 같은 프로젝트에 여는 동작도 확인합니다. `npm.cmd run test:win -- --window --taskbar`는 Windows 접근성 API로 테스트 파일의 작업표시줄 버튼 이름도 대조합니다. 그룹화 등으로 개별 버튼이 노출되지 않는 환경에서는 이 단계만 `SKIP`으로 표시합니다.
3. `package:win`은 빌드 당시와 소스가 일치하는지 확인하고 아래 파일을 `dist`에 만듭니다. 전체 작업 폴더를 압축하지 마세요.
4. `test:package`는 아카이브를 별도 폴더에 풀어 파일 목록과 해시를 대조하고 확장의 실행 경로로 테스트용 토론을 읽습니다.

| 배포 파일 | 용도 |
|---|---|
| `Sian-1.5.0-win-x64.zip` | 앱, CLI, MCP 서버가 포함된 EXE, 시작 안내, 제3자 고지와 선택 사항인 `web/tab` 폴더 |
| `Sian-1.5.0-win-x64.mcpb` | [MCP Bundle](https://github.com/modelcontextprotocol/mcpb/blob/main/MANIFEST.md) 형식의 선택적 Windows 데스크톱 확장 |
| `Sian-1.5.0-source.zip` | 소스, 예시 PNG와 GIF, 잠금 파일, 문서와 독립 실행 가능한 검사 |
| `SHA256SUMS.txt` | 세 배포 파일과 내부 EXE의 SHA-256 |

빌드 결과는 서명되지 않습니다. 체크섬은 같은 파일인지 대조하기 위한 값입니다. [공식 릴리스](https://github.com/Rockbell7777/Sian/releases)에 첨부할 때는 위 파일만 선별합니다. 개인 설정, 개발 DB, 기존 Git 이력, 테스트 기록은 배포 대상에서 제외합니다.

개인과 조직은 로컬에서 무료로 빌드하고 수정할 수 있습니다. 별도 배포·판매와 기여에 관한 [이용 조건](../LICENSE)을 확인하세요. 소스 ZIP, 실행 파일, Windows ZIP과 MCP 확장에 동일한 이용 조건이 포함됩니다.

## 운영 중 확인할 점

- `brand.json`의 표기 이름과 실행 파일 이름은 데이터 폴더, 세션 ID, MCP 도구명과 분리되어 있습니다. EXE 경로를 바꿨다면 해당 클라이언트의 설정을 다시 복사하세요.
- 독립 실행판의 기본 보관함은 `%LOCALAPPDATA%\Sian\data`, 개발용 보관함은 소스 폴더의 `.local`입니다. 구버전 이관 직전의 DB는 보관함 안 `backups`에 복사합니다. 이 사본에도 화면과 메모가 들어 있으니 배포하지 마세요.
- `review.sqlite`에 고정 화면, 메모와 토론용 이미지를 보관합니다. `preview`에는 CLI에서 요청한 PNG 사본이 생깁니다. 메모와 화면은 로컬에서 암호화되지 않습니다.
- 이 도구는 신뢰하는 로컬 웹 프로젝트용입니다. 파일에 포함된 자바스크립트가 실행됩니다. 로컬 API의 GET 요청도 상태를 바꾸는 앱에서는 테스트 전용 서버를 사용하세요.
