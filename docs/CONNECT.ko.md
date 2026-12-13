# 시안과 함께 이야기하기

**토론 준비**를 누르면 그 시점의 배치, 메모와 스크롤 위치가 저장됩니다. 창을 닫아도 남습니다. 시안은 채팅을 읽거나 메시지를 대신 보내지 않습니다. AI가 검토하려면 아래 방법 중 하나를 사용하세요.

## 1. 계정 설정 없이 붙여 넣기

**Chat → 한 장으로 복사**를 누르고 채팅창에 붙여 넣습니다. 변경한 화면에 번호가 표시되고 화면 바깥에 같은 번호로 메모와 요청이 붙습니다. 추가 파일이 생기지 않습니다.

텍스트를 따로 전달하거나 메모가 너무 길어 한 장에 들어가지 않을 때는 **요청 복사**를 누르고 채팅창에 붙여 넣습니다. 이어서 **번호 이미지 복사**를 눌러 같은 채팅에 붙여 넣으세요. 보관함에서는 원본과 번호 없는 배치도 확인할 수 있습니다.

이 방법은 웹 채팅, 다른 PC에서 실행하는 AI, 로컬 도구를 사용할 수 없는 환경에서도 쓸 수 있습니다. 요청을 보내기 전에 화면에 개인 정보가 있는지 확인하세요.

배치 검토라면 한 장과 메모로 시작하세요. “마지막 턴에 이 안내가 뜰 때만 카드와 겹쳐요. 좁은 화면에서도 안내가 보이게 해 주세요.”처럼 조건을 써 두면 정지 화면으로 알기 어려운 동작까지 설명할 수 있습니다.

이미지에는 소스 파일이나 실행 권한이 포함되지 않습니다. 대화로 방향을 정한 뒤 실제 변경을 요청할 때는 해당 프로젝트를 열 수 있는 코딩 도구에 맡기거나 필요한 파일을 따로 제공하세요.

## 2. 내 PC에서 명령을 실행할 수 있는 AI

### AI가 먼저 화면 열기

**홈 → AI와 시작하기 → Codex · Work · CLI**에 원하는 장면을 입력하고 **시작 문구 복사**를 누르세요. 복사한 문구를 원래 작업하던 대화에 붙입니다. 실행 파일 경로가 포함되므로 로컬에서 신뢰하는 도구에만 전달하세요. 시안이 임의로 도구를 등록하거나 다른 앱을 제어하지 않습니다.

로컬 코딩 도구는 다음 순서로 사용할 수 있습니다. 아래 예시에서는 주문 앱이 로컬에서 실행 중이라고 가정합니다. 각자의 경로, 주소와 세션을 사용하세요.

```powershell
& 'C:\앱\Sian.exe' --guide
& 'C:\앱\Sian.exe' --capabilities
& 'C:\앱\Sian.exe' open 'http://localhost:5173/orders' --new-project '스토어' --screen '주문 목록' --session shop --json
& 'C:\앱\Sian.exe' list --session shop --json
```

- `--guide`에 사용 순서가 있고 `--capabilities`는 지원하는 입력과 명령 예시를 JSON으로 보여 줍니다.
- `open --json`은 창을 연 뒤 응답합니다. 같은 세션에 창이 있으면 그 창을 사용합니다. 창을 처음 여는 명령에서 `--json`을 빼면 창을 닫을 때까지 명령이 끝나지 않습니다.
- 1.4.5부터 홈과 보관함에는 같은 데이터 폴더의 프로젝트가 함께 나옵니다. 실행 파일을 두 번 클릭하고 **내 프로젝트 → 이어서 편집**을 누르거나 **보관함**에서 화면 이름을 검색하세요. 창에서 다른 프로젝트를 열어도 CLI와 MCP의 조회 범위는 그대로입니다.
- HTML 파일이나 로컬 주소를 편집으로 열면 이름을 생략해도 이 세션에 초안이 자동 저장됩니다. 창을 닫은 뒤 경로 없이 같은 세션을 열면 마지막 초안으로 돌아옵니다. 다른 화면을 같은 프로젝트에 추가할 때는 `--new-project` 대신 응답이나 `list`에 나온 `projectKey`를 `--project`에 넣으세요. 화면 이름은 `--screen`으로 바꿉니다. 이 옵션은 클릭 순서를 실행하지 않습니다.
- 로그인이 필요한 등 준비가 어려운 장면은 사용자가 직접 만든 `.sian` 파일을 열 수도 있습니다. 가져오기 여부는 시안 창에서 확인합니다.

### 같은 화면의 디자인 대안 비교

“같은 내용으로 조작 중심, 정보 중심 대안 두 개를 시안에 띄워 줘”라고 코딩 AI에게 요청해 보세요. 새 대화에서는 **홈 → 대안 요청문**으로 목표와 조건만 골라 넘길 수 있습니다. 이 요청문에는 로컬 실행 경로가 들어갑니다. 새 대화의 결과가 기존 방향과 반드시 달라지는 것은 아닙니다.

```powershell
.\Sian.exe compare A.html B.html C.html --name '가방 탐색' --original current.html --label '정보 중심' --label '아이템 중심' --label '조작 중심' --session web --json
.\Sian.exe compare A.html B.html --original-id 3 --session web --json
.\Sian.exe compare --group '응답의 group 값' D.html --session web --json
.\Sian.exe compare --group '응답의 group 값' --session web --json
```

- 첫 명령은 묶음을 만들고 `group`과 `candidates`를 반환합니다. `--label`을 쓸 때는 원본을 뺀 후보마다 하나씩 같은 순서로 지정하세요. 생략하면 파일 이름을 사용합니다. 현재 프로젝트에 추가하려면 `--project`와 `projectKey`를 쓰세요.
- `--original-id`는 해당 연결에 저장된 장면의 현재 초안을 사본으로 포함합니다. 크기는 그 장면을 따릅니다. 파일만 사용하는 새 묶음은 기본 1280×800이며 `--size 390x844`처럼 바꿀 수 있습니다.
- `--group`은 파일이 있으면 추가하고 없으면 다시 엽니다. 원본을 합쳐 2~12개 화면입니다. HTML과 로컬 서버가 지원되며 실제 스크립트가 실행됩니다. 독립적으로 열리는 신뢰할 수 있는 예제만 쓰세요. 한 후보라도 준비하지 못하면 묶음 전체를 저장하지 않습니다.
- 비교 화면에서 기본안 하나와 참고안들을 골라 **토론 준비**를 누르세요. `read --json`과 `info --json`의 `comparison.items`에 기본안이 먼저 오고, 선택한 안마다 `role`, `screen`, `note`, `id`, `version`, `projectVersion`과 `changes`가 있습니다. `read`에는 각 안의 `files`도 있습니다. 지정한 장면 하나를 읽을 때는 `--id`와 그 장면의 `--version`을 사용합니다.
- 후보별 `version`은 같은 후보의 수정 순서이고 `projectVersion`은 프로젝트 전체 번호입니다. `changes[].appearance`에 일반 문구와 글꼴·색·간격 제안이 포함될 수 있습니다. `text[].slot`은 원본의 자식 노드 위치입니다. 실제 구현은 최신 소스의 구조와 반응형 동작을 확인한 뒤 결정하세요.

### 토론 준비한 버전 읽기

**토론 준비 → CLI → 명령문 복사**를 누르고 로컬 코딩 도구의 채팅에 붙여 넣으세요. 이 요청에는 이 PC의 프로그램 경로, 세션, 시안 번호와 버전 번호가 들어갑니다. 도구가 명령을 실행하고 로컬 이미지를 열 권한이 있어야 합니다. 같은 명령을 직접 PowerShell에서 실행해도 됩니다.

**명령문 복사**는 이미 저장한 시안을 읽어 달라는 요청입니다. 새 동작을 시안에서 직접 시험하고 싶다면 코딩 도구에 이렇게 요청해 보세요.

> 원본 파일은 그대로 두고, 알림이 나타나는 순간을 재현하는 임시 HTML을 만들어 주세요. 이 파일을 시안의 별도 세션에서 열어 제가 실행을 눌러 확인할 수 있게 해 주세요.

도구가 시안을 처음 쓴다면 실행 파일의 위치와 함께 `& 'C:\앱\Sian.exe' open 'C:\미리보기\알림.html' --session preview`처럼 여는 방법도 알려 주세요. 경로는 현재 환경에 맞추세요. 작업 중인 `web` 창은 계속 열려 있고 미리보기는 `preview` 창에 뜹니다. 같은 세션 이름을 다시 쓰면 그 창을 재사용합니다.

실제로 조작하려면 HTML에 해당 동작이 구현되어 있어야 합니다. 탭에서 가져온 정지 장면은 계속 편집용으로 열립니다.

설치 폴더에서 다음을 실행하면 어떤 시안을 읽는지 확인할 수 있습니다.

```powershell
.\Sian.exe sources
.\Sian.exe list
.\Sian.exe history --session web
.\Sian.exe info --session web --json
.\Sian.exe read --session web --json
```

- `sources`는 열 수 있는 화면과 위치를 표시합니다. 저장 당시의 원본 경로가 필요할 때는 `sources --id 1`처럼 시안 번호를 지정하세요. 이 출력에는 로컬 경로가 들어가니 외부 채팅에 전달하기 전에 확인하세요. `list`는 저장된 시안을, `history`는 프로젝트별 토론 제안, 반영본, 현재 지정을 표시합니다.
- `info`는 메모와 수치를 읽습니다. 원본 정보가 저장된 장면에서는 화면 종류와 이름도 표시합니다. 이미지를 준비한 버전에는 원래 좌표와 최종 좌표가 들어갑니다. 상위 영역도 함께 옮긴 경우 하위 버튼에 직접 준 이동량과 화면상 이동량이 다를 수 있습니다.
- `changes`의 `copyOf`는 사본이 참조한 원래 요소입니다. `annotation`이 있는 항목은 화면 검토를 위한 선과 도형입니다. 표시 자체를 UI에 구현하지 마세요.
- `read`는 추가로 보관함의 `preview` 아래에 PNG를 준비해 `files.original`, `files.draft`, `files.marked` 경로를 줍니다. 각각 원본, 번호 없는 배치, 번호를 붙인 배치입니다.
- 기본 조회는 현재 토론 대상입니다. 이 PC에 접근 가능한 CLI는 다른 저장 버전도 번호로 읽을 수 있고 `--draft`를 명시하면 편집 중인 초안도 읽습니다. 토론 지정 해제가 이미 전달한 자료나 파일 접근 권한을 회수하지는 않습니다.

보관함에 보이는 v번호는 프로젝트 안에서 여러 화면이 공유합니다. `history --json`에서 `projectKey`와 `projectVersion`을 확인하세요. 아래는 여행 노트 예제에서 v2를 읽고 v1과 비교하는 명령입니다. 다른 프로젝트에서는 `demo`를 실제 `projectKey`로 바꾸세요.

```powershell
.\Sian.exe history --json
.\Sian.exe read --project demo --project-version 2 --json
.\Sian.exe diff --project demo --from-project-version 1 --project-version 2
```

`--project` 대신 해당 버전의 시안 번호를 `--id`로 지정할 수도 있습니다. 예전 요청의 `--id`와 `--version`은 같은 시안 안의 고유 번호를 계속 가리킵니다. 이때 JSON의 `version`은 보관함의 `projectVersion`과 다를 수 있습니다. MCP에서 다음 이미지나 페이지를 요청할 때는 직전 응답에 있는 `id`와 `version`을 그대로 사용하세요.

## 3. 로컬 MCP로 연결하기

MCP는 AI 앱이 시안에 메모와 이미지를 요청하는 통로입니다. 사용자가 설정한 앱에서 시안을 로컬 프로세스로 실행합니다. 인터넷에 포트를 열거나 AI 비밀번호를 시안에 입력할 필요가 없습니다. 독립 배포판이며 앱 디렉터리의 심사나 제휴를 의미하지 않습니다.

### ChatGPT 데스크톱과 Codex

로컬 MCP 서버를 추가할 수 있는 환경에서 사용하세요. 시안의 **AI 연결 → ChatGPT**를 엽니다. ChatGPT 데스크톱의 **Settings → MCP servers → Add server**에서 이름을 `sian`, 방식을 **STDIO**로 지정하세요. 시안에서 복사한 명령과 각 인수를 순서대로 넣고 환경 변수 `SIAN_DATA_DIR`도 복사한 다음 저장하고 재시작합니다. [OpenAI 로컬 MCP 설정 안내](https://learn.chatgpt.com/docs/extend/mcp?surface=desktop)

Codex를 직접 설정하는 경우 **AI 연결 → Codex**에서 복사한 내용을 사용자 홈의 `.codex/config.toml`에 반영하세요. 같은 호스트의 데스크톱과 CLI는 설정을 공유할 수 있으므로 `sian`이 이미 있으면 중복으로 추가하지 마세요. 메뉴가 없거나 조직에서 제한한 환경에서는 **Chat**를 이용하세요.

### Claude Desktop

**독립 실행판의 기본 보관함과 web 세션**을 쓴다면 별도의 `Sian-1.5.0-win-x64.mcpb`를 사용할 수 있습니다. Claude Desktop의 **Settings → Desktop app → Extensions → Manage → Advanced settings → Install Extension**에서 고르세요. 신뢰하는 배포처에서 받은 파일인지 먼저 확인하세요. 직접 받은 확장은 새 버전도 직접 설치합니다. [Claude의 로컬 확장 설치 안내](https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop)

소스 폴더, 다른 세션이나 별도 보관함을 쓴다면 **AI 연결 → Claude · MCP**에서 JSON을 복사하세요. Windows에서는 Claude Desktop의 개발자 설정에서 구성 파일을 열어 `mcpServers` 아래에 `sian` 항목을 추가합니다. 다른 서버 설정은 유지하고 Claude Desktop을 완전히 종료한 뒤 다시 실행하세요. 확장과 수동 설정 중 한 가지만 사용하세요. [로컬 서버 구성 예시](https://modelcontextprotocol.io/docs/develop/connect-local-servers)

### 다른 로컬 MCP 클라이언트

```powershell
.\Sian.exe connect --format stdio
.\Sian.exe connect --format json
.\Sian.exe connect --format codex
```

해당 출력은 실행 경로와 설정 예시입니다. 자동 등록하지 않습니다. 실제로 실행할 명령은 `Sian.exe`, 인수는 `mcp`, `--session`, `web`입니다. 외부 서버 URL이 필요한 클라이언트에서는 **Chat**를 이용하세요.

### 연결 확인

토론 준비 후 **MCP → 요청 복사**로 요청을 전송하세요. 연결한 도구가 아래 두 가지를 제공합니다.

| 도구 | 입력과 결과 |
|---|---|
| `sian_review` | 첫 조회는 `{}`입니다. 비교 묶음이면 `comparison.items`에 선택한 화면들이 들어갑니다. 각 화면의 `id`와 `version`으로 다시 호출해 변경 사항을 읽으세요. 다음 페이지는 같은 번호와 `offset`에 `nextOffset` 값을 넣어 조회합니다. |
| `sian_image` | 방금 받은 `id`, `version`과 `view` 값 `original`, `draft`, `marked` 중 하나를 넣으면 PNG 한 장을 반환합니다. 장당 한도는 6 MiB입니다. |

이 서버에는 원본 코드 수정, 임의 경로 열기, 초안·전체 기록 조회 도구가 없습니다. **보관함 → 지정 해제**로 이후의 MCP 조회를 막을 수 있습니다. 이미 AI가 받은 정보에는 해당 서비스의 보관 정책이 적용됩니다. 다른 버전으로 지정이 바뀌었다면 새 요청을 복사하세요. 구버전에서 넘어온 기록은 다시 지정해야 할 수 있습니다.

## 세션과 별도 보관함

같은 보관함과 세션 이름으로 다시 열면 기존 창을 사용합니다. 기본 이름은 `web`입니다. 이름에는 한글, 영문, 숫자, 하이픈과 밑줄을 1~64자로 쓸 수 있습니다. 채팅방과 자동으로 묶이지 않으므로 다른 대화의 토론 대상을 따로 관리할 때는 구분해 주세요.

홈과 보관함은 여러 세션의 프로젝트를 한 창에 표시합니다. 예를 들어 기본 창에서 `shop`의 초안을 열어 토론을 준비하면 **CLI → 명령문 복사**에 `--session shop`이 들어갑니다. `web`의 토론 대상은 그대로입니다. `list`, `history`, `read`와 MCP는 지정한 세션 범위에서만 조회합니다. 이 구분은 같은 PC 사용자의 접근을 차단하는 보안 경계로 쓰지 마세요.

```powershell
.\Sian.exe open demo --session 여행
.\Sian.exe connect --session 여행 --format stdio
.\Sian.exe open --data-dir "D:\SianData"
.\Sian.exe connect --data-dir "D:\SianData" --format json
```

독립 실행판은 `%LOCALAPPDATA%\Sian\data`를 사용합니다. 소스 폴더 안의 실행 파일과 `node review.mjs`는 해당 소스의 `.local`을 사용합니다. CLI와 MCP로 읽을 때에는 해당 시안의 **보관함 경로와 세션**을 맞추세요. 명령줄의 `--data-dir`과 동일한 값을 MCP에서는 환경 변수 `SIAN_DATA_DIR`로 전달하세요. 실행 파일을 옮겼다면 설정도 갱신합니다.
