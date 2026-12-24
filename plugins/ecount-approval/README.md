# ecount-approval

이카운트 전자결재에서 내가 결재할 문서와 내가 올린 기안을 조회합니다. 조회만 하며 승인·반려는 하지 않습니다.

## 요구 환경

macOS, Node.js 20.11 이상, 맥에서 실행하는 Claude Code

## 사용

| 스킬 | 용도 |
|---|---|
| `/ecount-approval:setup` | 최초 설정과 재설정 명령 안내 |
| `/ecount-approval:check` | 결재 목록 조회. "결재 확인해 줘"라고 해도 됩니다. |
| `/ecount-approval:uninstall` | 제거 전 비밀번호와 데이터 삭제 명령 안내 |

설치 후 `/ecount-approval:setup`이 보여 주는 명령을 터미널에서 실행하세요.

## 동작

1. `check` 스킬이 열리면 Claude Code가 `scripts/ecount.mjs`를 실행합니다.
2. 스크립트가 키체인의 비밀번호로 로그인하고, 설정에서 지정한 목록 화면의 첫 페이지를 읽습니다.
3. Claude는 결과만 받아 정리합니다. 비밀번호는 Claude에 전달되지 않습니다.

10분 안에 다시 호출하면 새로 로그인하지 않고 최근 결과를 돌려줍니다. 로그인에 한 번 실패하면 다시 설정할 때까지 시도하지 않습니다.

## 저장 위치

| 항목 | 위치 |
|---|---|
| 비밀번호 | 맥 로그인 키체인의 `ecount-approval` |
| 회사코드, 아이디, 화면 위치, 최근 결과, 로그인 세션 | `~/.claude/plugins/data/` 아래의 플러그인 폴더 |

키체인 항목은 `security` 명령으로 등록하므로, 같은 맥 계정에서 실행되는 다른 프로그램도 이 명령으로 읽을 수 있습니다.

## 문제 해결

| 코드 | 원인과 조치 |
|---|---|
| `SETUP_REQUIRED`, `DEPENDENCY`, `KEYCHAIN` | 설정 명령을 다시 실행 |
| `LOGIN_FAILED`, `LOGIN_BLOCKED` | 비밀번호, 추가 인증, 중복 로그인을 확인한 뒤 설정 명령을 다시 실행 |
| `VIEW_NOT_FOUND` | 이카운트 메뉴나 화면이 바뀜. 설정에서 화면을 다시 지정 |
| `ATTENDANCE_ON` | 이카운트 로그인 화면의 출근체크를 끔 |
| `TIMEOUT`, `BUSY` | 잠시 후 다시 시도 |

## 변경 이력

- 1.0.0: 첫 버전
