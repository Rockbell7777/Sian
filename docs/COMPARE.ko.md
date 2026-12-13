# 화면 편집부터 AI 검토까지

[시안 소개](../README.md) · [비교표 이미지](tools-ko.png) · [결제 화면으로 따라 하기](CHECKOUT.ko.md)

2026년 12월 14일 기준입니다. 시안 1.5.0은 실행 결과와 소스 코드를 확인했습니다. 나머지 제품은 본문 아래에 연결한 각 개발사의 공개 설명을 기준으로 했으며 직접 설치해 대조하지 않았습니다. 요금제, 권한, 운영 체제와 연결한 도구에 따라 이용 범위가 달라집니다.

**☑ 지원 확인　◧ 부분 지원　× 미지원 확인　— 공식 자료로 미확인**

가로선은 인용한 자료만으로 판단하기 어려웠다는 뜻입니다. 각 열에 표시한 제품과 연동 경로만 비교했습니다. 같은 표시라도 실행 방식은 다를 수 있습니다.

## 화면 편집

| 기능 | 시안 | Layout Sketch | Figma + MCP | Claude Design | ChatGPT 브라우저 | ChatGPT Sites |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| 실행 중인 웹에서 시작 | ☑ | ☑ | ☑ | — | ☑ | — |
| 요소 이동·복제 | ☑ | ☑ | ☑ | ☑ | — | — |
| 화면 문구 직접 수정 | ☑ | ☑ | ☑ | ☑ | ☑ | — |
| 글꼴·색 직접 조절 | ☑ | ☑ | ☑ | ☑ | ☑ | — |
| 주변 요소 자동 배치 | ◧ | ☑ | ☑ | ◧ | — | — |

## 장면과 디자인 비교

| 기능 | 시안 | Layout Sketch | Figma + MCP | Claude Design | ChatGPT 브라우저 | ChatGPT Sites |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| 웹 장면 저장 후 재편집 | ☑ | — | ☑ | — | — | — |
| 여러 안을 따로 보관 | ☑ | — | ☑ | ☑ | — | ☑ |
| 저장한 버전 목록 조회 | ☑ | — | ☑ | × | — | ☑ |
| 두 안 나란히 보기 | ☑ | — | ☑ | ☑ | — | — |
| 여러 HTML 일괄 비교 | ☑ | — | — | — | — | — |

## AI 검토와 협업

| 기능 | 시안 | Layout Sketch | Figma + MCP | Claude Design | ChatGPT 브라우저 | ChatGPT Sites |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| AI로 새 화면 생성 | × | — | ☑ | ☑ | — | ☑ |
| 요소별 메모·주석 | ☑ | ☑ | ☑ | ☑ | ☑ | — |
| 번호별 변경 목록 출력 | ☑ | ☑ | — | — | — | — |
| MCP로 특정 안 검토 | ☑ | — | ☑ | — | — | — |
| 제안과 구현 결과 연결 | ☑ | — | — | — | — | — |
| 동료에게 편집권 부여 | × | — | ☑ | ☑ | — | ☑ |

## 표를 읽는 기준

- **화면 편집**　실행 중인 브라우저 화면에서 시작하는지, 요소나 레이어를 직접 움직이고 복제하는지 구분했습니다. 문구와 서체·색은 사용자가 값을 바꿔 결과를 미리 보는 경우도 포함합니다. 메시지로 수정을 부탁하는 것만으로는 직접 수정에 표시하지 않았습니다.
- **주변 요소 자동 배치**　레이아웃 규칙에 따라 다른 요소의 위치를 다시 계산하면 지원, 충돌한 이웃 밀기나 같은 줄에서 순서 교환까지 확인되면 부분 지원으로 표시했습니다.
- **장면과 버전**　특정 순간의 웹 화면을 다시 편집할 수 있는 사본으로 남겨야 장면 저장에 해당합니다. 여러 안 보관에는 별도 사본, 프레임 또는 아트보드 복제, 허용된 Remix를 포함합니다. 한 작업의 버전 목록과 여러 독립 후보는 각각 따로 봤습니다.
- **나란히 보기와 일괄 비교**　두 안을 동시에 볼 수 있으면 나란히 보기에 표시했습니다. 여러 HTML 일괄 비교는 로컬 HTML 파일 여러 개를 한 번에 한 비교 묶음으로 열고 각각 편집할 수 있는 경우입니다.
- **AI 생성과 메모**　제품 자체나 명시한 연동이 새 UI를 생성하는지 확인했습니다. 외부에서 제작한 파일을 여는 기능은 따로 봤습니다. 메모는 화면의 특정 요소나 위치에 남긴 의견, 번호별 목록은 이미지의 번호와 대응하는 변경 설명을 뜻합니다.
- **AI와 동료의 접근**　MCP로 특정 장면이나 프레임을 지정해 읽는 기능과, 다른 사람이 같은 작업물을 편집할 권한을 주는 기능을 구분했습니다.
- **구현 결과 연결**　선택했던 제안 버전에 별도로 구현한 화면을 연결해 두고 두 기록을 다시 확인할 수 있는지 살폈습니다.

## 제품별 확인 자료

### 시안 1.5.0

[결제 예제](examples/checkout/B-payment.html)에서 원본과 세 후보를 열어 결제 우선 안을 기본안으로, 상단 안내 안을 참고안으로 선택했습니다. 버튼을 위로 155px 옮기고 문구를 ‘다른 카드 쓰기’로 바꾼 뒤 글자색, 배경색과 메모를 저장했습니다. Windows 실행 파일의 MCP와 CLI가 기본안 v2와 참고안 v1의 변경 내용 및 이미지를 동일하게 읽는 것을 확인했습니다. [구현 예제](examples/checkout-result.html)를 연결한 뒤에도 토론 대상은 유지됐습니다.

[주변 밀기](../web/push.mjs)는 이동·크기 조절 중 새로 겹치는 같은 부모의 이웃을 여유 공간 안에서 밉니다. 실제 반응형 배치는 별도 구현과 검증이 필요합니다. [대안 요청문](../web/brief.mjs)은 외부 코딩 도구에 줄 요청을 작성합니다. 시안은 새 UI를 직접 생성하거나 다른 사용자 계정에 편집권을 부여하지 않습니다. [장면과 버전](../START.ko.md) · [CLI 및 MCP의 조회 범위](CONNECT.ko.md)

### Layout Sketch

[Chrome 웹 스토어의 개발자 설명](https://chromewebstore.google.com/detail/layout-sketch/iloapahbkbkkcbhmcdidmeolfnpadojp)에서 현재 탭의 요소 이동과 복제, 텍스트·서체·색상 편집, Reflow 및 Stack·Grid 설정, 요소별 메모와 번호가 붙은 전후 자료를 확인했습니다. Claude Code로 보내는 전용 브리지도 안내합니다. 해당 설명만으로 특정 버전을 MCP로 지정할 수 있는지는 판단하지 않았습니다.

### Figma Design + MCP

[Code to canvas](https://developers.figma.com/docs/figma-mcp-server/code-to-canvas/)로 실행 중인 화면을 편집 가능한 레이어로 가져올 수 있습니다. 프레임을 나란히 놓고 복제하거나, 특정 프레임의 링크를 연결된 에이전트에 전달합니다. [Write to canvas](https://developers.figma.com/docs/figma-mcp-server/write-to-canvas/)에서는 지원 클라이언트가 신규 프레임과 구성 요소를 만들 수 있습니다.

[텍스트 속성](https://help.figma.com/hc/en-us/articles/360039956434-Guide-to-text-in-Figma-Design)과 [자동 배치](https://help.figma.com/hc/en-us/articles/360040451373-Guide-to-auto-layout-in-Figma)는 디자인 편집기 기능입니다. 자동 배치는 해당 규칙을 적용한 프레임을 기준으로 했습니다. [버전 기록](https://help.figma.com/hc/en-us/articles/360038006754-View-a-file-s-version-history) · [댓글](https://help.figma.com/hc/en-us/articles/360039825314-Guide-to-comments-in-Figma) · [파일과 편집 권한 공유](https://help.figma.com/hc/en-us/articles/360040531773-Share-files-and-prototypes)

### Claude Artifacts의 Design

[Claude Design 가이드](https://support.claude.com/en/articles/14604416-get-started-with-claude-design)에서 생성, 인라인 댓글, 아트보드와 레이어 이동·복제, 텍스트·속성 편집과 공유 권한을 확인했습니다. 행·열·격자에 속한 레이어를 단축키로 이동하면 옆 레이어와 순서를 바꿉니다. 같은 캔버스에 여러 아트보드를 배치하는 것도 나란히 보기에 포함했습니다. 알려진 제한에 명시된 버전 기록 미지원은 Design에 한정합니다. [일반 Artifacts 가이드](https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them)와 적용 범위가 다릅니다.

### ChatGPT 데스크톱 앱의 내장 브라우저

[브라우저 가이드](https://learn.chatgpt.com/docs/browser)에 따르면 로컬 웹을 열고 특정 요소나 영역에 댓글을 남길 수 있습니다. Adjust로 문구와 서체, 간격, 색을 변경해 미리 보고 대화로 전달할 수 있습니다. 드래그로 영역을 선택하는 동작은 요소 이동에서 제외했습니다. 브라우저 밖에서 에이전트가 수행하는 코드 수정도 이 열에서 제외했습니다.

### ChatGPT Sites

[사이트 제작과 Remix](https://learn.chatgpt.com/docs/sites/creating-a-site)에서는 대화로 사이트를 만들고 허용된 사이트에서 별도 사본을 시작할 수 있습니다. [저장 버전 관리](https://learn.chatgpt.com/docs/sites/managing-a-site)를 통해 배포 전에 여러 버전을 저장하고 조회할 수 있습니다. [공유 설정](https://learn.chatgpt.com/docs/sites/publishing-and-sharing)에서 협업을 지원하는 워크스페이스의 구성원에게 편집 권한을 부여할 수 있습니다.
